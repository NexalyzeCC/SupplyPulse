/**
 * watchlist-sync-background — refreshes the watchlists and screens suppliers.
 *
 * The "-background" suffix grants Netlify's 15-minute budget (the UK list
 * alone is ~50 MB). Do not rename it. Auth: X-Scheduled-Secret only.
 *
 * Body:
 *   { mode: "full" }                       nightly (watchlist-cron.js): sync
 *                                          every enabled list, then screen
 *                                          every supplier.
 *   { mode: "screen", supplierIds: [...] } screen just these suppliers
 *                                          (kicked when suppliers are added
 *                                          or imported); no download.
 */

const { createClient } = require("@supabase/supabase-js");
const { hasScheduledSecret } = require("./lib/secrets");
const { captureError } = require("./lib/sentry");
const { isUuid } = require("./lib/http");
const { enabledLists } = require("./lib/screening/sources");
const { syncList } = require("./lib/screening/sync");
const { loadIndex, screenSuppliers, loadAllSuppliers } = require("./lib/screening/screen");

const MAX_SCREEN_IDS = 500;

function getServiceClient() {
  return createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });
}

/** Pure: validated request, exported for tests. */
function parseRequest(body) {
  let parsed = {};
  try {
    parsed = body ? JSON.parse(body) : {};
  } catch {
    return null;
  }
  if (parsed.mode === "screen") {
    const ids = Array.isArray(parsed.supplierIds) ? parsed.supplierIds.filter(isUuid).slice(0, MAX_SCREEN_IDS) : [];
    return ids.length ? { mode: "screen", supplierIds: ids } : null;
  }
  return { mode: "full" };
}

exports.handler = async (event) => {
  if (!hasScheduledSecret(event)) {
    console.warn("[watchlist-sync] rejected: missing or wrong secret");
    return { statusCode: 401 };
  }
  const req = parseRequest(event.body);
  if (!req) return { statusCode: 400 };

  const supabase = getServiceClient();
  const now = new Date();

  try {
    if (req.mode === "full") {
      for (const list of enabledLists()) {
        const result = await syncList(supabase, list, { now });
        console.log(`[watchlist-sync] ${list.id}: ${result.status}${result.entries != null ? ` (${result.entries})` : ""}${result.error ? ` — ${result.error}` : ""}`);
        if (result.status === "failed" || result.status === "refused") {
          captureError(new Error(`watchlist ${list.id} ${result.status}: ${result.error}`), { fn: "watchlist-sync" });
        }
      }
    }

    const { index, entryCount } = await loadIndex(supabase);
    if (entryCount === 0) {
      console.warn("[watchlist-sync] no watchlist entries loaded — nothing to screen against");
      return { statusCode: 200 };
    }

    let suppliers;
    if (req.mode === "screen") {
      const { data, error } = await supabase.from("suppliers").select("id, user_id, name").in("id", req.supplierIds);
      if (error) throw error;
      suppliers = data ?? [];
    } else {
      suppliers = await loadAllSuppliers(supabase);
    }

    const result = await screenSuppliers(supabase, suppliers, index, now);
    console.log(`[watchlist-sync] screened ${result.screened} suppliers against ${entryCount} entries: ${result.matches} matches, ${result.removed} stale removed`);
    return { statusCode: 200 };
  } catch (err) {
    captureError(err, { fn: "watchlist-sync", mode: req.mode });
    console.error("[watchlist-sync] failed:", err.message ?? err);
    return { statusCode: 500 };
  }
};

exports.parseRequest = parseRequest;
