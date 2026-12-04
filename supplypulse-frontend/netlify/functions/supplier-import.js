/**
 * POST /.netlify/functions/supplier-import
 *
 * Body: { csv: string, dryRun?: boolean }   (dryRun defaults to true)
 *
 * Bulk-adds suppliers from a CSV (template: /supplier-import-template.csv).
 *   • dryRun: true  → preview only: every row with its status and problems,
 *                     plus a summary ("40 will be added, 2 duplicates").
 *   • dryRun: false → same checks, then inserts the "ok" rows. For paid and
 *                     partner/invoiced plans, a full first scan is queued for
 *                     each new supplier at once (source "import", which doesn't
 *                     use up the manual-scan cap) and several workers are
 *                     kicked so ~150 suppliers are scored within about an hour.
 *                     Free accounts get their scans on the normal schedule.
 *
 * Rules (lib/supplier-import.js): header row with a "name" column; at most
 * 200 rows; duplicates within the file and against existing suppliers are
 * skipped; rows past the plan's supplier limit are reported, not added.
 * Slack webhooks are not importable — set them per supplier.
 *
 * Returns: 200 { dryRun: true,  summary, rows }
 *          201 { dryRun: false, summary, rows, imported, scansQueued }
 * Errors:  400 { error: "empty_file" | "missing_name_column" | "no_rows" |
 *                "too_many_rows", message }
 */

const { createClient } = require("@supabase/supabase-js");
const { verifyUser } = require("./lib/auth");
const { preflight } = require("./lib/cors");
const { json, methodNotAllowed, parseJsonBody, serverError } = require("./lib/http");
const { enforceRateLimit, LIMITS } = require("./lib/rate-limit");
const { SupplierImport, MAX_IMPORT_CSV_CHARS } = require("./lib/schemas");
const { loadPlan } = require("./lib/plan");
const { planImport } = require("./lib/supplier-import");
const { kickWorker, kickScreening, workersFor } = require("./lib/kick-worker");
const { captureError } = require("./lib/sentry");
const { TIER_LIMITS } = require("./suppliers");

function getServiceClient() {
  return createClient(
    process.env.SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    { auth: { persistSession: false } },
  );
}

/** Instant first scans for paid and granted plans only (cost control). */
function queuesFirstScans(plan) {
  return plan.tier !== "starter";
}

async function loadExisting(supabase, userId) {
  const { data, error } = await supabase
    .from("suppliers")
    .select("name, country")
    .eq("user_id", userId)
    .limit(1000);
  if (error) throw error;
  return data ?? [];
}

exports.handler = async (event) => {
  const pre = preflight(event);
  if (pre) return pre;
  if (event.httpMethod !== "POST") return methodNotAllowed();

  const { user, error: authError } = await verifyUser(event);
  if (!user) return json(401, { error: authError ?? "Unauthorized" });

  const limited = await enforceRateLimit(`u:${user.id}:supplier-import`, LIMITS.supplierImport);
  if (limited) return limited;

  // JSON escaping can roughly double a CSV's size, so allow headroom.
  const parsed = parseJsonBody(event, SupplierImport, { maxBytes: MAX_IMPORT_CSV_CHARS * 2 + 1024 });
  if (parsed.response) return parsed.response;
  const dryRun = parsed.data.dryRun !== false;

  const supabase = getServiceClient();

  try {
    const [plan, existing] = await Promise.all([
      loadPlan(supabase, user.id),
      loadExisting(supabase, user.id),
    ]);
    const limit = TIER_LIMITS[plan.tier] ?? TIER_LIMITS.starter;

    const result = planImport(parsed.data.csv, { existing, limit });
    if (!result.ok) return json(400, { error: result.error, message: result.message });

    const { rows, toInsert, summary } = result;
    if (dryRun) return json(200, { dryRun: true, tier: plan.tier, summary, rows });

    if (toInsert.length === 0) {
      return json(201, { dryRun: false, tier: plan.tier, summary, rows, imported: 0, scansQueued: 0 });
    }

    const { data: inserted, error: insertErr } = await supabase
      .from("suppliers")
      .insert(toInsert.map((s) => ({ ...s, user_id: user.id })))
      .select("id");
    if (insertErr) throw insertErr;

    // Watchlist screening for every new supplier, whatever the plan.
    await kickScreening((inserted ?? []).map((s) => s.id), "supplier-import");

    let scansQueued = 0;
    if (queuesFirstScans(plan)) {
      const jobs = (inserted ?? []).map((s) => ({
        supplier_id: s.id, user_id: user.id, mode: "full", source: "import",
      }));
      const { data: queued, error: enqueueErr } = await supabase.rpc("enqueue_scan_jobs", { p_jobs: jobs });
      if (enqueueErr) {
        // The suppliers are in; the daily schedule will still scan them.
        captureError(enqueueErr, { fn: "supplier-import", step: "enqueue", userId: user.id });
      } else {
        scansQueued = Number(queued ?? 0);
        if (scansQueued > 0) await kickWorker({ count: workersFor(scansQueued), caller: "supplier-import" });
      }
    }

    return json(201, {
      dryRun: false,
      tier: plan.tier,
      summary,
      rows,
      imported: inserted?.length ?? 0,
      scansQueued,
    });
  } catch (err) {
    return serverError(err, { fn: "supplier-import", userId: user.id });
  }
};

exports.queuesFirstScans = queuesFirstScans;
