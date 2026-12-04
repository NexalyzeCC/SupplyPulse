/**
 * Screens suppliers against the entries in watchlist_entries and stores the
 * results in screening_matches (migration 0015). Batch-oriented: a few
 * queries for the whole run, not per supplier.
 */

const { buildIndex, matchName } = require("./match");
const { enabledLists } = require("./sources");

const PAGE = 1000;
const CHUNK = 500;
const ID_CHUNK = 200;

async function selectPaged(build) {
  const rows = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await build().range(from, from + PAGE - 1);
    if (error) throw error;
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE) break;
  }
  return rows;
}

/** All entries of the enabled lists, as a match index. */
async function loadIndex(supabase, env = process.env) {
  const ids = enabledLists(env).map((l) => l.id);
  const entries = await selectPaged(() =>
    supabase
      .from("watchlist_entries")
      .select("list_id, external_id, name, aliases, programs, countries")
      .in("list_id", ids)
      .order("id"));
  return { index: buildIndex(entries), entryCount: entries.length };
}

/**
 * Pure: the match rows to upsert for these suppliers, and which existing
 * pending matches no longer match (to delete). Reviewed matches are never
 * deleted — they are history.
 * @param {Array<{ id:string, user_id:string, name:string }>} suppliers
 * @param {Array<{ id:string, supplier_id:string, list_id:string, entry_external_id:string, status:string }>} existing
 */
function planScreening(suppliers, existing, index, now = new Date()) {
  const nowIso = now.toISOString();
  const upserts = [];
  const current = new Set();
  for (const s of suppliers) {
    for (const m of matchName(s.name, index)) {
      current.add(`${s.id}|${m.entry.list_id}|${m.entry.external_id}`);
      upserts.push({
        supplier_id: s.id,
        user_id: s.user_id,
        list_id: m.entry.list_id,
        entry_external_id: m.entry.external_id,
        entry_name: m.entry.name,
        matched_name: m.matchedName,
        entry_programs: m.entry.programs ?? [],
        entry_countries: m.entry.countries ?? [],
        score: m.score,
        last_seen_at: nowIso,
      });
    }
  }
  const staleIds = existing
    .filter((e) => e.status === "pending" && !current.has(`${e.supplier_id}|${e.list_id}|${e.entry_external_id}`))
    .map((e) => e.id);
  return { upserts, staleIds };
}

/**
 * @param {Array<{ id:string, user_id:string, name:string }>} suppliers
 * @returns {Promise<{ screened:number, matches:number, removed:number }>}
 */
async function screenSuppliers(supabase, suppliers, index, now = new Date()) {
  if (suppliers.length === 0) return { screened: 0, matches: 0, removed: 0 };
  const ids = suppliers.map((s) => s.id);

  const existing = [];
  for (let i = 0; i < ids.length; i += ID_CHUNK) {
    const part = await selectPaged(() =>
      supabase
        .from("screening_matches")
        .select("id, supplier_id, list_id, entry_external_id, status")
        .in("supplier_id", ids.slice(i, i + ID_CHUNK))
        .order("id"));
    existing.push(...part);
  }

  const { upserts, staleIds } = planScreening(suppliers, existing, index, now);

  // Status and review fields are not in the payload, so a re-screen never
  // resets a person's decision.
  for (let i = 0; i < upserts.length; i += CHUNK) {
    const { error } = await supabase
      .from("screening_matches")
      .upsert(upserts.slice(i, i + CHUNK), { onConflict: "supplier_id,list_id,entry_external_id" });
    if (error) throw error;
  }
  for (let i = 0; i < staleIds.length; i += ID_CHUNK) {
    const { error } = await supabase.from("screening_matches").delete().in("id", staleIds.slice(i, i + ID_CHUNK));
    if (error) throw error;
  }
  for (let i = 0; i < ids.length; i += ID_CHUNK) {
    const { error } = await supabase
      .from("suppliers").update({ last_screened_at: now.toISOString() }).in("id", ids.slice(i, i + ID_CHUNK));
    if (error) throw error;
  }
  return { screened: suppliers.length, matches: upserts.length, removed: staleIds.length };
}

async function loadAllSuppliers(supabase) {
  return selectPaged(() => supabase.from("suppliers").select("id, user_id, name").order("id"));
}

module.exports = { loadIndex, planScreening, screenSuppliers, loadAllSuppliers };
