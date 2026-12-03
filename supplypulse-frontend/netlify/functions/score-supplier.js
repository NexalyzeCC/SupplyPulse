/**
 * POST /.netlify/functions/score-supplier
 *
 * Body: { supplierId: string, forceRefresh?: boolean }
 *
 * Enqueues a scan and returns 202 immediately. The actual agent loop runs in
 * scan-worker-background, which has a 15-minute budget instead of this
 * endpoint's 10 seconds.
 *
 * Auth:
 *   • Normal callers  — Bearer token verified via verifyUser()
 *   • Scheduled scans — X-Scheduled-Secret header matching SCHEDULED_SECRET
 *
 * Cost controls for user calls (every real scan costs search + LLM money):
 *   • forceRefresh is ignored, so the worker's one-score-per-supplier-per-UTC-
 *     day idempotency check always applies;
 *   • Free (starter): only a supplier that has never been scored;
 *   • all tiers: MANUAL_SCAN_LIMITS manual jobs per MANUAL_SCAN_WINDOW_MS
 *     (Free: 3 per 7 days; paid: per 24 h). Job history survives supplier
 *     deletion (migration 0009), so delete + re-add can't reset the count.
 *
 * Returns: { ok: true, jobId, status: "queued" | "already_queued" }
 * Errors:  403 { error: "upgrade_required" },
 *          429 { error: "scan_limit_reached", limit, window: "day" | "week" }
 */

const { createClient } = require("@supabase/supabase-js");
const { verifyUser }   = require("./lib/auth");
const { preflight }    = require("./lib/cors");
const { json, methodNotAllowed, parseJsonBody, serverError } = require("./lib/http");
const { hasScheduledSecret } = require("./lib/secrets");
const { enforceRateLimit, LIMITS } = require("./lib/rate-limit");
const { ScoreSupplier } = require("./lib/schemas");
const { effectiveTier, MANUAL_SCAN_LIMITS, MANUAL_SCAN_WINDOW_MS } = require("./suppliers");

const DAY_MS = 24 * 60 * 60 * 1000;
const LONGEST_WINDOW_MS = Math.max(...Object.values(MANUAL_SCAN_WINDOW_MS));

function knownTier(rawTier) {
  return Object.hasOwn(MANUAL_SCAN_LIMITS, rawTier) ? rawTier : "starter";
}

/** "day" or "week", for the 429 body and the UI message. */
function windowLabel(tier) {
  return MANUAL_SCAN_WINDOW_MS[knownTier(tier)] > DAY_MS ? "week" : "day";
}

/**
 * Counts manual jobs created inside the tier's window.
 * @param {Array<{ created_at:string }>} jobs — manual jobs over LONGEST_WINDOW_MS
 * @param {string} tier
 * @param {number} nowMs
 */
function countJobsInWindow(jobs, tier, nowMs) {
  const since = nowMs - MANUAL_SCAN_WINDOW_MS[knownTier(tier)];
  return jobs.filter((j) => Date.parse(j.created_at) >= since).length;
}

function getServiceClient() {
  return createClient(
    process.env.SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    { auth: { persistSession: false } },
  );
}

/**
 * Pure gating decision, exported for tests.
 * @param {{ tier:string, hasScore:boolean, manualJobsInWindow:number }} input
 * @returns {{ allowed:true } | { allowed:false, status:number, error:string, limit?:number, window?:string }}
 */
function manualScanDecision({ tier: rawTier, hasScore, manualJobsInWindow }) {
  const tier = knownTier(rawTier);
  if (tier === "starter" && hasScore) {
    return { allowed: false, status: 403, error: "upgrade_required" };
  }
  const limit = MANUAL_SCAN_LIMITS[tier];
  if (manualJobsInWindow >= limit) {
    return { allowed: false, status: 429, error: "scan_limit_reached", limit, window: windowLabel(tier) };
  }
  return { allowed: true };
}

async function checkManualScan(supabase, userId, supplierId) {
  // Fetch over the longest window, then count per the user's tier window.
  const since = new Date(Date.now() - LONGEST_WINDOW_MS).toISOString();

  const [subRes, scoreRes, jobsRes] = await Promise.all([
    supabase
      .from("user_subscriptions")
      .select("tier, status")
      .eq("user_id", userId)
      .maybeSingle(),
    supabase
      .from("supplier_scores")
      .select("id", { count: "exact", head: true })
      .eq("supplier_id", supplierId),
    supabase
      .from("scan_jobs")
      .select("created_at")
      .eq("user_id", userId)
      .eq("source", "manual")
      .gte("created_at", since)
      .limit(1000),
  ]);

  for (const r of [subRes, scoreRes, jobsRes]) {
    if (r.error) throw r.error;
  }

  const tier = effectiveTier(subRes.data);
  return manualScanDecision({
    tier,
    hasScore: (scoreRes.count ?? 0) > 0,
    manualJobsInWindow: countJobsInWindow(jobsRes.data ?? [], tier, Date.now()),
  });
}

/** Fire-and-forget kick so a queued job starts without waiting for the cron. */
async function kickWorker() {
  // APP_URL first: under `netlify dev`, URL can point at the deployed site,
  // which would send local jobs to the production worker.
  const base = process.env.APP_URL ?? process.env.URL;
  if (!base) return;
  try {
    // Background functions always answer 202, even when the worker then
    // rejects the secret, so a 2xx here only means the request was delivered.
    const res = await fetch(`${base}/.netlify/functions/scan-worker-background`, {
      method:  "POST",
      headers: { "X-Scheduled-Secret": process.env.SCHEDULED_SECRET ?? "" },
    });
    if (!res.ok) {
      console.warn(`[score-supplier] Worker kick to ${base} rejected: HTTP ${res.status}`);
    }
  } catch (err) {
    console.warn("[score-supplier] Worker kick failed (non-fatal):", err.message);
  }
}

exports.handler = async (event) => {
  const pre = preflight(event);
  if (pre) return pre;

  if (event.httpMethod !== "POST") return methodNotAllowed();

  const scheduled = hasScheduledSecret(event);
  let authedUserId = null;

  if (!scheduled) {
    const { user, error: authError } = await verifyUser(event);
    if (!user) return json(401, { error: authError ?? "Unauthorized" });
    authedUserId = user.id;

    const limited = await enforceRateLimit(`u:${user.id}:score-supplier`, LIMITS.scanTrigger);
    if (limited) return limited;
  }

  const parsed = parseJsonBody(event, ScoreSupplier);
  if (parsed.response) return parsed.response;
  const { supplierId } = parsed.data;
  // Only the trusted scheduler may bypass the once-a-day idempotency check.
  const forceRefresh = scheduled && parsed.data.forceRefresh === true;

  const supabase = getServiceClient();

  try {
    // ── Resolve owner + confirm access ───────────────────────────────────────
    // Service-role bypasses RLS, so ownership is enforced here in handler code.
    const { data: supplier, error: supErr } = await supabase
      .from("suppliers")
      .select("id, user_id")
      .eq("id", supplierId)
      .maybeSingle();

    if (supErr)    throw supErr;
    if (!supplier) return json(404, { error: "Supplier not found" });

    if (!scheduled) {
      if (supplier.user_id !== authedUserId) {
        // Same response as a missing supplier — don't confirm it exists.
        return json(404, { error: "Supplier not found" });
      }

      const decision = await checkManualScan(supabase, authedUserId, supplierId);
      if (!decision.allowed) {
        const { status, ...body } = decision;
        delete body.allowed;
        return json(status, body);
      }
    }

    // ── Enqueue ──────────────────────────────────────────────────────────────
    const { data: job, error: jobErr } = await supabase
      .from("scan_jobs")
      .insert({
        supplier_id:   supplierId,
        user_id:       supplier.user_id,
        force_refresh: forceRefresh,
        source:        scheduled ? "scheduled" : "manual",
      })
      .select("id")
      .single();

    if (jobErr) {
      // Unique partial index — a scan is already queued or running.
      if (jobErr.code === "23505") {
        const { data: active } = await supabase
          .from("scan_jobs")
          .select("id")
          .eq("supplier_id", supplierId)
          .in("status", ["queued", "running"])
          .maybeSingle();
        return json(202, {
          ok: true,
          jobId: active?.id ?? null,
          status: "already_queued",
        });
      }
      throw jobErr;
    }

    await kickWorker();

    return json(202, { ok: true, jobId: job.id, status: "queued" });
  } catch (err) {
    return serverError(err, { fn: "score-supplier", supplierId });
  }
};

exports.manualScanDecision = manualScanDecision;
exports.countJobsInWindow = countJobsInWindow;
