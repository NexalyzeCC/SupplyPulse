/**
 * /.netlify/functions/suppliers
 *
 * GET    — list the authenticated user's suppliers with their latest score
 * POST   — create a new supplier (tier-gated: Starter ≤ 3, Pro ≤ 25)
 * PUT    — update an existing supplier (ownership check)
 * DELETE — delete an existing supplier (ownership check)
 *
 * All methods require a valid Bearer token verified via verifyUser().
 * The database only lets users read these rows (migration 0008), so this
 * handler is the only way to write them — keep every check here.
 */

const { createClient } = require("@supabase/supabase-js");
const { verifyUser }   = require("./lib/auth");
const { preflight } = require("./lib/cors");
const {
  json,
  methodNotAllowed,
  parseJsonBody,
  isUuid,
  serverError,
} = require("./lib/http");
const { enforceRateLimit, LIMITS } = require("./lib/rate-limit");
const { SupplierCreate, SupplierUpdate } = require("./lib/schemas");
const { PLAN_COLUMNS, effectiveTier } = require("./lib/plan");
const { kickScreening } = require("./lib/kick-worker");
const {
  sanitizeText,
  sanitizeSupplierName,
  sanitizeSlackWebhook,
} = require("./lib/sanitize");

// ─── Tier limits ──────────────────────────────────────────────────────────────
// Keep in sync with src/lib/plans.ts and netlify/functions/stripe-tiers.js.

const TIER_LIMITS = {
  starter:    3,
  pro:        25,
  // Capped: an unlimited plan has unlimited cost-to-serve. Larger accounts
  // are handled by hand ("contact us").
  enterprise: 150,
};

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Manual "Scan now" jobs per user per rolling window (MANUAL_SCAN_WINDOW_MS).
 * Starter may only scan a supplier that has never been scored (see
 * score-supplier.js). Since migration 0009 scan_jobs survive supplier
 * deletion, so deleting and re-adding suppliers still counts against these.
 * Pro is 25/day (not 50): worst case ≈ 25 × $0.045 × 30 ≈ $34/month < $49.
 */
const MANUAL_SCAN_LIMITS = {
  starter:    3,
  pro:        25,
  enterprise: 150,
};

/** Window the manual-scan cap is counted over. Free: 3 per week. */
const MANUAL_SCAN_WINDOW_MS = {
  starter:    7 * DAY_MS,
  pro:        DAY_MS,
  enterprise: DAY_MS,
};

const SLACK_ERROR =
  "slack_webhook must be a Slack incoming webhook URL (https://hooks.slack.com/services/…)";

// ─── Helpers ──────────────────────────────────────────────────────────────────

function getServiceClient() {
  return createClient(
    process.env.SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    { auth: { persistSession: false } },
  );
}

/** "" / null → null; otherwise an allowlisted Slack URL, or undefined if invalid. */
function cleanSlackInput(value) {
  if (value == null || value.trim() === "") return null;
  return sanitizeSlackWebhook(value) ?? undefined;
}

// ─── Handler ──────────────────────────────────────────────────────────────────

exports.handler = async (event) => {
  const pre = preflight(event);
  if (pre) return pre;

  // ── Auth (all methods) ─────────────────────────────────────────────────────
  const { user, error: authError } = await verifyUser(event);
  if (!user) {
    return json(401, { error: authError ?? "Unauthorized" });
  }

  const limited = await enforceRateLimit(`u:${user.id}:suppliers`, LIMITS.default);
  if (limited) return limited;

  const supabase = getServiceClient();
  const method   = event.httpMethod;

  try {
    // ── GET — list suppliers with latest score ───────────────────────────────
    if (method === "GET") {
      const { data, error } = await supabase
        .from("suppliers")
        .select(`
          *,
          supplier_scores ( id, score, direction, created_at )
        `)
        .eq("user_id", user.id)
        .order("created_at", { ascending: false });

      if (error) throw error;

      // Collapse the supplier_scores array to just the most recent entry
      const suppliers = (data ?? []).map((s) => {
        const scores = Array.isArray(s.supplier_scores) ? s.supplier_scores : [];
        scores.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
        const rest = { ...s };
        delete rest.supplier_scores;
        return { ...rest, latest_score: scores[0] ?? null };
      });

      return json(200, suppliers);
    }

    // ── POST — create a new supplier ─────────────────────────────────────────
    if (method === "POST") {
      const parsed = parseJsonBody(event, SupplierCreate);
      if (parsed.response) return parsed.response;
      const { name, country, category, criticality, alert_threshold, slack_webhook } = parsed.data;

      // ── Sanitize all user-supplied strings ─────────────────────────────────
      const cleanName = sanitizeSupplierName(name);
      if (!cleanName) {
        return json(400, { error: "name is invalid after sanitisation" });
      }
      const cleanCountry  = country  != null ? sanitizeText(country,  80) : null;
      const cleanCategory = category != null ? sanitizeText(category, 80) : null;

      const cleanSlack = cleanSlackInput(slack_webhook);
      if (cleanSlack === undefined) return json(400, { error: SLACK_ERROR });

      const { data: sub } = await supabase
        .from("user_subscriptions")
        .select(PLAN_COLUMNS)
        .eq("user_id", user.id)
        .maybeSingle();

      const { count } = await supabase
        .from("suppliers")
        .select("id", { count: "exact", head: true })
        .eq("user_id", user.id);

      const limitCheck = checkSupplierLimit(sub, count ?? 0);
      if (!limitCheck.allowed) {
        return json(403, {
          error: "supplier_limit_reached",
          tier:  limitCheck.tier,
          limit: limitCheck.limit,
        });
      }

      // ── Insert ─────────────────────────────────────────────────────────────
      const { data, error } = await supabase
        .from("suppliers")
        .insert({
          name:            cleanName,
          country:         cleanCountry,
          category:        cleanCategory,
          criticality:     criticality     ?? "medium",
          alert_threshold: alert_threshold ?? 40,
          slack_webhook:   cleanSlack,
          user_id:         user.id,
        })
        .select()
        .single();

      if (error) throw error;
      // Watchlist screening for the new supplier (results within a minute).
      await kickScreening([data.id], "suppliers");
      return json(201, data);
    }

    // ── PUT — update an existing supplier ───────────────────────────────────
    if (method === "PUT") {
      const parsed = parseJsonBody(event, SupplierUpdate);
      if (parsed.response) return parsed.response;
      const {
        supplierId,
        name,
        country,
        category,
        criticality,
        alert_threshold,
        slack_webhook,
      } = parsed.data;

      // ── Ownership check ────────────────────────────────────────────────────
      const { data: existing, error: fetchErr } = await supabase
        .from("suppliers")
        .select("id")
        .eq("id", supplierId)
        .eq("user_id", user.id)
        .maybeSingle();

      if (fetchErr) throw fetchErr;
      if (!existing) {
        return json(404, { error: "Supplier not found or access denied" });
      }

      // ── Build update payload (only include provided fields, sanitised) ─────
      const updates = {};
      if (name !== undefined) {
        const cleanName = sanitizeSupplierName(name);
        if (!cleanName) {
          return json(400, { error: "name is invalid after sanitisation" });
        }
        updates.name = cleanName;
      }
      if (country !== undefined) {
        updates.country = country != null ? sanitizeText(country, 80) : null;
      }
      if (category !== undefined) {
        updates.category = category != null ? sanitizeText(category, 80) : null;
      }
      if (criticality     !== undefined) updates.criticality     = criticality;
      if (alert_threshold !== undefined) updates.alert_threshold = alert_threshold;
      if (slack_webhook !== undefined) {
        const cleanSlack = cleanSlackInput(slack_webhook);
        if (cleanSlack === undefined) return json(400, { error: SLACK_ERROR });
        updates.slack_webhook = cleanSlack;
      }

      if (Object.keys(updates).length === 0) {
        return json(400, { error: "No fields to update" });
      }

      // ── Update ─────────────────────────────────────────────────────────────
      const { data, error } = await supabase
        .from("suppliers")
        .update(updates)
        .eq("id", supplierId)
        .eq("user_id", user.id)
        .select()
        .single();

      if (error) throw error;
      if (updates.name !== undefined) await kickScreening([data.id], "suppliers");
      return json(200, data);
    }

    // ── DELETE — remove a supplier ───────────────────────────────────────────
    if (method === "DELETE") {
      const supplierId = event.queryStringParameters?.supplierId;
      if (!isUuid(supplierId)) {
        return json(400, { error: "supplierId query param must be a valid id" });
      }

      // ── Ownership check ────────────────────────────────────────────────────
      const { data: existing, error: fetchErr } = await supabase
        .from("suppliers")
        .select("id")
        .eq("id", supplierId)
        .eq("user_id", user.id)
        .maybeSingle();

      if (fetchErr) throw fetchErr;
      if (!existing) {
        return json(404, { error: "Supplier not found or access denied" });
      }

      const { error } = await supabase
        .from("suppliers")
        .delete()
        .eq("id", supplierId)
        .eq("user_id", user.id);

      if (error) throw error;
      return json(200, { success: true });
    }

    return methodNotAllowed();
  } catch (err) {
    return serverError(err, { fn: "suppliers", method, userId: user.id });
  }
};

/**
 * @param sub — a user_subscriptions row selected with PLAN_COLUMNS (lib/plan.js)
 * @returns {{ allowed:boolean, tier:string, limit:number }}
 */
function checkSupplierLimit(sub, currentCount) {
  const tier  = effectiveTier(sub);
  const limit = TIER_LIMITS[tier] ?? TIER_LIMITS.starter;
  return { allowed: currentCount < limit, tier, limit };
}

// Re-exported for existing callers; the logic lives in lib/plan.js.
exports.effectiveTier = effectiveTier;
exports.checkSupplierLimit = checkSupplierLimit;
exports.TIER_LIMITS = TIER_LIMITS;
exports.MANUAL_SCAN_LIMITS = MANUAL_SCAN_LIMITS;
exports.MANUAL_SCAN_WINDOW_MS = MANUAL_SCAN_WINDOW_MS;
