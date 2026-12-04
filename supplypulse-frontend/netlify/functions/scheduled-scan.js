/**
 * scheduled-scan — daily cron (06:00 UTC) that enqueues monitoring scans.
 *
 * Per supplier (see lib/agent/scan-mode.js):
 *   • Pro / Business → a cheap "light" news check most days, plus a weekly
 *                      "full" re-score on a staggered weekday (or whenever the
 *                      last score is 8+ days old). A light check escalates to
 *                      a full re-score on its own when it finds material news.
 *   • Free (starter) → one full scan on Mondays.
 *   • Partner / invoiced grants (lib/plan.js) scan as their granted tier.
 *   • status !== active and no running grant → never scanned.
 *   • Each user is capped at their plan's supplier limit (oldest suppliers
 *     first), so a downgraded account isn't still scanning 25 suppliers.
 *
 * SCAN_LIGHT_MODE=0 restores daily full scans for paid plans (rollback).
 *
 * Jobs go in through the enqueue_scan_jobs() RPC (migration 0009), which
 * skips suppliers that already have a queued/running job. The worker is then
 * kicked; scan-worker-cron re-kicks every 10 minutes until the queue drains.
 */

const { schedule } = require("@netlify/functions");
const { createClient } = require("@supabase/supabase-js");
const { pickScanMode } = require("./lib/agent/scan-mode");
const { TIER_LIMITS } = require("./suppliers");
const { PLAN_COLUMNS, resolvePlan } = require("./lib/plan");

const PAGE_SIZE    = 1000;   // PostgREST's default max rows per response
const ENQUEUE_CHUNK = 500;
const USER_ID_CHUNK = 200;   // keep the .in() filter well under URL limits

function getServiceClient() {
  return createClient(
    process.env.SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    { auth: { persistSession: false } },
  );
}

/**
 * Pure: which suppliers to scan today, and how. Exported for tests.
 * @param {Array<{ id:string, user_id:string, created_at:string, last_scored_at:string|null }>} suppliers
 * @param {Map<string, { tier:string, status:string }>} subsByUser
 * @param {Date} now
 * @param {{ lightEnabled?: boolean }} [opts]
 * @returns {Array<{ supplier_id:string, user_id:string, mode:"full"|"light" }>}
 */
function selectScheduledJobs(suppliers, subsByUser, now, { lightEnabled = true } = {}) {
  const byUser = new Map();
  for (const s of suppliers) {
    if (!s.user_id) continue;
    if (!byUser.has(s.user_id)) byUser.set(s.user_id, []);
    byUser.get(s.user_id).push(s);
  }

  const jobs = [];
  for (const [userId, list] of byUser) {
    const sub = subsByUser.get(userId);
    if (!sub) continue;
    // Lapsed Stripe plan with no running grant → not scanned at all.
    const { tier, source } = resolvePlan(sub, now);
    if (source === "none") continue;

    const capped = [...list]
      .sort((a, b) =>
        (Date.parse(a.created_at) || 0) - (Date.parse(b.created_at) || 0) ||
        String(a.id).localeCompare(String(b.id)))
      .slice(0, TIER_LIMITS[tier]);

    for (const s of capped) {
      const mode = pickScanMode({
        tier,
        supplierId:   s.id,
        lastScoredAt: s.last_scored_at ?? null,
        now,
        lightEnabled,
      });
      if (mode) jobs.push({ supplier_id: s.id, user_id: s.user_id, mode });
    }
  }
  return jobs;
}

async function loadAllSuppliers(supabase) {
  const all = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabase
      .from("suppliers")
      .select("id, user_id, created_at, last_scored_at")
      .order("id")
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    all.push(...(data ?? []));
    if (!data || data.length < PAGE_SIZE) break;
  }
  return all;
}

async function loadSubscriptions(supabase, userIds) {
  const subs = new Map();
  for (let i = 0; i < userIds.length; i += USER_ID_CHUNK) {
    const { data, error } = await supabase
      .from("user_subscriptions")
      .select(`user_id, ${PLAN_COLUMNS}`)
      .in("user_id", userIds.slice(i, i + USER_ID_CHUNK));
    if (error) throw error;
    for (const r of data ?? []) subs.set(r.user_id, r);
  }
  return subs;
}

async function enqueueJobs(supabase, jobs) {
  let queued = 0;
  for (let i = 0; i < jobs.length; i += ENQUEUE_CHUNK) {
    const { data, error } = await supabase.rpc("enqueue_scan_jobs", {
      p_jobs: jobs.slice(i, i + ENQUEUE_CHUNK),
    });
    if (error) throw error;
    queued += Number(data ?? 0);
  }
  return queued;
}

async function kickWorker() {
  const base = process.env.URL ?? process.env.APP_URL;
  if (!base) return;
  try {
    await fetch(`${base}/.netlify/functions/scan-worker-background`, {
      method:  "POST",
      headers: { "X-Scheduled-Secret": process.env.SCHEDULED_SECRET ?? "" },
    });
  } catch (err) {
    console.warn("[scheduled-scan] worker kick failed (non-fatal):", err.message);
  }
}

const handler = async () => {
  // Evaluate "now" per invocation: module scope is cached on warm Lambdas.
  const now = new Date();
  const lightEnabled = process.env.SCAN_LIGHT_MODE !== "0";
  console.log(`[scheduled-scan] Starting ${now.toISOString()} (light mode ${lightEnabled ? "on" : "off"})`);

  const supabase = getServiceClient();

  try {
    // Two queries rather than an embedded join: suppliers and
    // user_subscriptions share only auth.users as a parent, no direct FK.
    const suppliers = await loadAllSuppliers(supabase);
    if (suppliers.length === 0) {
      console.log("[scheduled-scan] No suppliers found");
      return { statusCode: 200 };
    }

    const userIds = [...new Set(suppliers.map((s) => s.user_id).filter(Boolean))];
    const subsByUser = await loadSubscriptions(supabase, userIds);

    const jobs = selectScheduledJobs(suppliers, subsByUser, now, { lightEnabled });
    const full = jobs.filter((j) => j.mode === "full").length;
    console.log(
      `[scheduled-scan] ${jobs.length} jobs (${full} full, ${jobs.length - full} light) ` +
      `from ${suppliers.length} suppliers`,
    );
    if (jobs.length === 0) return { statusCode: 200 };

    const queued = await enqueueJobs(supabase, jobs);
    console.log(`[scheduled-scan] Queued ${queued} (rest already queued/running)`);

    await kickWorker();
    return { statusCode: 200 };
  } catch (err) {
    console.error("[scheduled-scan] failed:", err.message ?? err);
    return { statusCode: 500 };
  }
};

exports.handler = schedule("0 6 * * *", handler);
exports.selectScheduledJobs = selectScheduledJobs;
