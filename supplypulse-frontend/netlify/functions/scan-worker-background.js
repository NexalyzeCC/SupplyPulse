/**
 * scan-worker-background — drains the scan_jobs queue.
 *
 * The "-background" filename suffix is what grants this function Netlify's
 * 15-minute budget instead of the standard 10-second request limit. Renaming
 * it silently reintroduces the timeouts this queue exists to fix.
 *
 * Claims jobs one at a time via the claim_scan_job() RPC (FOR UPDATE SKIP
 * LOCKED), so several concurrent workers never pick up the same job.
 *
 * Auth: X-Scheduled-Secret only. Never user-facing.
 */

const { createClient } = require("@supabase/supabase-js");
const { runAgentLoop } = require("./lib/agent/loop");
const { captureError } = require("./lib/sentry");
const { hasScheduledSecret } = require("./lib/secrets");

const MAX_ATTEMPTS   = 3;
const MAX_JOBS_PER_RUN = 50;
const TIME_BUDGET_MS = 13 * 60 * 1_000;  // stop claiming with 2 min to spare

function getServiceClient() {
  return createClient(
    process.env.SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    { auth: { persistSession: false } },
  );
}

/** Exponential backoff: 1 min, then 5 min. */
function backoffMs(attempts) {
  return attempts <= 1 ? 60_000 : 300_000;
}

async function claimJob(supabase) {
  const { data, error } = await supabase.rpc("claim_scan_job");
  if (error) {
    console.error("[scan-worker] claim error:", error.message);
    return null;
  }
  return Array.isArray(data) ? data[0] ?? null : data ?? null;
}

/**
 * Spend accumulates across attempts: a failed attempt still paid for its
 * searches and model calls, and margins must include that.
 */
function accumulatedCost(job, attemptCostUsd) {
  const prior = Number(job.cost_usd ?? 0) || 0;
  const now   = Number(attemptCostUsd ?? 0) || 0;
  return Math.round((prior + now) * 100_000) / 100_000;
}

// Both updates are guarded by status='running': if the supplier was deleted
// mid-run its job is already 'canceled' and must stay that way.

async function completeJob(supabase, job, result) {
  await supabase
    .from("scan_jobs")
    .update({
      status:      "done",
      outcome:     result.outcome ?? null,
      finished_at: new Date().toISOString(),
      score_id:    result.scoreId ?? null,
      cost_usd:    accumulatedCost(job, result.costUsd),
      error:       null,
    })
    .eq("id", job.id)
    .eq("status", "running");
}

async function failJob(supabase, job, err) {
  const exhausted = job.attempts >= MAX_ATTEMPTS;
  const cost_usd  = accumulatedCost(job, err.costUsd);

  await supabase
    .from("scan_jobs")
    .update(
      exhausted
        ? {
            status:      "failed",
            finished_at: new Date().toISOString(),
            error:       String(err.message ?? err).slice(0, 1000),
            cost_usd,
          }
        : {
            // Back to the queue for another attempt.
            status:        "queued",
            started_at:    null,
            scheduled_for: new Date(Date.now() + backoffMs(job.attempts)).toISOString(),
            error:         String(err.message ?? err).slice(0, 1000),
            cost_usd,
          },
    )
    .eq("id", job.id)
    .eq("status", "running");

  if (exhausted) {
    captureError(err, { fn: "scan-worker", jobId: job.id, supplierId: job.supplier_id });
  }
}

exports.handler = async (event) => {
  if (!hasScheduledSecret(event)) {
    return { statusCode: 401, body: "Unauthorized" };
  }

  const supabase = getServiceClient();
  const startMs  = Date.now();
  let processed = 0, succeeded = 0, failed = 0;

  console.log("[scan-worker] Draining queue…");

  while (processed < MAX_JOBS_PER_RUN && Date.now() - startMs < TIME_BUDGET_MS) {
    const job = await claimJob(supabase);
    if (!job) break;   // queue empty

    processed++;
    console.log(
      `[scan-worker] Job ${job.id} — supplier ${job.supplier_id} ` +
      `(${job.mode ?? "full"}, attempt ${job.attempts})`,
    );

    try {
      const result = await runAgentLoop(job.supplier_id, {
        forceRefresh: job.force_refresh,
        mode:         job.mode ?? "full",
      });
      await completeJob(supabase, job, result);
      succeeded++;
    } catch (err) {
      console.error(`[scan-worker] Job ${job.id} failed:`, err.message);
      await failJob(supabase, job, err);
      failed++;
    }
  }

  console.log(
    `[scan-worker] Done — ${processed} processed, ${succeeded} ok, ${failed} failed, ` +
    `${Math.round((Date.now() - startMs) / 1000)}s`,
  );

  return { statusCode: 200, body: JSON.stringify({ processed, succeeded, failed }) };
};

exports.accumulatedCost = accumulatedCost;
