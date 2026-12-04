/** Freshness of the enabled watchlists, for screens and reports. */

const { enabledLists } = require("./sources");

async function listStatus(supabase) {
  const ids = enabledLists().map((l) => l.id);
  const { data, error } = await supabase
    .from("watchlist_lists")
    .select("id, name, publisher, source_url, entry_count, last_synced_at, last_error")
    .in("id", ids)
    .order("id");
  if (error) throw error;
  return data ?? [];
}

module.exports = { listStatus };
