/**
 * scan-worker-cron — every 10 minutes, nudges the background worker.
 *
 * Catches jobs whose inline kick was lost and retries that have come due.
 * A -background function can't be scheduled directly, hence this wrapper.
 *
 * Also prunes expired rate-limit counters (lib/rate-limit.js).
 */

const { schedule } = require("@netlify/functions");
const { createClient } = require("@supabase/supabase-js");

async function pruneRateLimits() {
  try {
    const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false },
    });
    const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const { error } = await supabase.from("rate_limits").delete().lt("window_start", cutoff);
    if (error) console.warn("[scan-worker-cron] rate_limits prune failed:", error.message);
  } catch (err) {
    console.warn("[scan-worker-cron] rate_limits prune failed:", err.message);
  }
}

const handler = async () => {
  try {
    const res = await fetch(`${process.env.URL}/.netlify/functions/scan-worker-background`, {
      method:  "POST",
      headers: { "X-Scheduled-Secret": process.env.SCHEDULED_SECRET ?? "" },
    });
    console.log("[scan-worker-cron] kicked worker:", res.status);
  } catch (err) {
    console.error("[scan-worker-cron] kick failed:", err.message);
  }

  await pruneRateLimits();
  return { statusCode: 200 };
};

exports.handler = schedule("*/10 * * * *", handler);
