/**
 * Fire-and-forget kick(s) of scan-worker-background so queued jobs start
 * without waiting for scan-worker-cron. Never throws.
 *
 * Each worker run drains jobs one at a time (claim_scan_job uses FOR UPDATE
 * SKIP LOCKED), so kicking several runs works through a big queue in
 * parallel — the CSV import uses this to score ~150 suppliers in about an hour.
 */

const MAX_PARALLEL_KICKS = 4;

async function kickWorker({ count = 1, caller = "kick-worker" } = {}) {
  // APP_URL first: under `netlify dev`, URL can point at the deployed site,
  // which would send local jobs to the production worker.
  const base = process.env.APP_URL ?? process.env.URL;
  if (!base) return;
  const n = Math.max(1, Math.min(MAX_PARALLEL_KICKS, Math.floor(count)));

  await Promise.all(
    Array.from({ length: n }, async () => {
      try {
        // Background functions always answer 202, even when the worker then
        // rejects the secret, so a 2xx here only means the request arrived.
        const res = await fetch(`${base}/.netlify/functions/scan-worker-background`, {
          method: "POST",
          headers: { "X-Scheduled-Secret": process.env.SCHEDULED_SECRET ?? "" },
        });
        if (!res.ok) console.warn(`[${caller}] Worker kick to ${base} rejected: HTTP ${res.status}`);
      } catch (err) {
        console.warn(`[${caller}] Worker kick failed (non-fatal):`, err.message);
      }
    }),
  );
}

/**
 * Fire-and-forget POST to another background function (e.g. watchlist
 * screening for newly added suppliers). Never throws.
 */
async function kickBackground(fnName, body, caller = "kick-background") {
  const base = process.env.APP_URL ?? process.env.URL;
  if (!base) return;
  try {
    const res = await fetch(`${base}/.netlify/functions/${fnName}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Scheduled-Secret": process.env.SCHEDULED_SECRET ?? "" },
      body: JSON.stringify(body ?? {}),
    });
    if (!res.ok) console.warn(`[${caller}] ${fnName} kick rejected: HTTP ${res.status}`);
  } catch (err) {
    console.warn(`[${caller}] ${fnName} kick failed (non-fatal):`, err.message);
  }
}

/** Screens just these suppliers against the watchlists, in the background. */
function kickScreening(supplierIds, caller) {
  if (!supplierIds?.length) return Promise.resolve();
  return kickBackground("watchlist-sync-background", { mode: "screen", supplierIds }, caller);
}

/** How many parallel workers to start for `jobs` queued jobs (~15 jobs each). */
function workersFor(jobs) {
  return Math.max(1, Math.min(MAX_PARALLEL_KICKS, Math.ceil(jobs / 15)));
}

module.exports = { kickWorker, kickBackground, kickScreening, workersFor, MAX_PARALLEL_KICKS };
