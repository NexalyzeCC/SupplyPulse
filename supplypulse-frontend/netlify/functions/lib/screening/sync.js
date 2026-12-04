/**
 * Refreshes watchlist_entries from the publishers, one list at a time.
 *
 * Safety rules (build plan): a list is NOT replaced when its download fails,
 * parses to nothing, or shrinks by more than 20% since the last good sync —
 * a broken file must never silently empty a sanctions list. The refusal is
 * recorded in watchlist_lists.last_error and the old entries stay.
 */

const crypto = require("node:crypto");
const { listFiles } = require("./sources");

const MAX_SHRINK = 0.2;
const UPSERT_CHUNK = 500;
const DELETE_CHUNK = 200;
const PAGE = 1000;
const FETCH_TIMEOUT_MS = 120_000;
const USER_AGENT = "SupplyPulse-watchlist-sync/1.0 (+https://supplypulse.online)";

/** Pure: may a list with prevCount entries be replaced by one with newCount? */
function replaceDecision(prevCount, newCount) {
  if (!newCount) return { ok: false, reason: "parsed 0 entries" };
  if (prevCount > 0 && newCount < prevCount * (1 - MAX_SHRINK)) {
    return { ok: false, reason: `shrank from ${prevCount} to ${newCount} entries (>${MAX_SHRINK * 100}%)` };
  }
  return { ok: true };
}

/** Pure: entries with duplicate external ids merged (one upsert can't touch a row twice). */
function dedupeEntries(entries) {
  const byId = new Map();
  for (const e of entries) {
    const prev = byId.get(e.external_id);
    if (!prev) byId.set(e.external_id, { ...e });
    else {
      prev.aliases = [...new Set([...prev.aliases, e.name, ...e.aliases])].filter((n) => n !== prev.name);
      prev.programs = [...new Set([...prev.programs, ...e.programs])];
      prev.countries = [...new Set([...prev.countries, ...e.countries])];
    }
  }
  return [...byId.values()];
}

async function fetchText(url, fetchImpl = fetch) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetchImpl(url, { headers: { "User-Agent": USER_AGENT }, signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

async function existingIds(supabase, listId) {
  const ids = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("watchlist_entries")
      .select("external_id")
      .eq("list_id", listId)
      .order("external_id")
      .range(from, from + PAGE - 1);
    if (error) throw error;
    ids.push(...(data ?? []).map((r) => r.external_id));
    if (!data || data.length < PAGE) break;
  }
  return ids;
}

/**
 * @returns {Promise<{ list:string, status:"updated"|"unchanged"|"refused"|"failed", entries?:number, error?:string }>}
 */
async function syncList(supabase, list, { fetchImpl = fetch, now = new Date() } = {}) {
  const nowIso = now.toISOString();
  const record = (fields) =>
    supabase.from("watchlist_lists").update({ last_attempt_at: nowIso, ...fields }).eq("id", list.id);

  try {
    const urls = listFiles(list);
    const files = {};
    for (const [key, url] of Object.entries(urls)) files[key] = await fetchText(url, fetchImpl);

    const hash = crypto.createHash("sha256").update(Object.values(files).join("\n")).digest("hex");
    const entries = dedupeEntries(list.parse(files));

    const { data: prev, error: prevErr } = await supabase
      .from("watchlist_lists").select("entry_count, content_hash").eq("id", list.id).maybeSingle();
    if (prevErr) throw prevErr;

    const decision = replaceDecision(prev?.entry_count ?? 0, entries.length);
    if (!decision.ok) {
      await record({ last_error: `Refused: ${decision.reason}` });
      return { list: list.id, status: "refused", error: decision.reason };
    }

    if (prev?.content_hash === hash) {
      await record({ last_synced_at: nowIso, last_error: null });
      return { list: list.id, status: "unchanged", entries: entries.length };
    }

    for (let i = 0; i < entries.length; i += UPSERT_CHUNK) {
      const chunk = entries.slice(i, i + UPSERT_CHUNK).map((e) => ({ ...e, list_id: list.id, updated_at: nowIso }));
      const { error } = await supabase.from("watchlist_entries").upsert(chunk, { onConflict: "list_id,external_id" });
      if (error) throw error;
    }

    const keep = new Set(entries.map((e) => e.external_id));
    const stale = (await existingIds(supabase, list.id)).filter((id) => !keep.has(id));
    for (let i = 0; i < stale.length; i += DELETE_CHUNK) {
      const { error } = await supabase
        .from("watchlist_entries").delete().eq("list_id", list.id).in("external_id", stale.slice(i, i + DELETE_CHUNK));
      if (error) throw error;
    }

    const { error: updErr } = await record({
      entry_count: entries.length, content_hash: hash, last_synced_at: nowIso, last_error: null,
    });
    if (updErr) throw updErr;
    return { list: list.id, status: "updated", entries: entries.length };
  } catch (err) {
    const message = String(err?.message ?? err).slice(0, 500);
    await record({ last_error: `Failed: ${message}` });
    return { list: list.id, status: "failed", error: message };
  }
}

module.exports = { replaceDecision, dedupeEntries, syncList, fetchText, MAX_SHRINK };
