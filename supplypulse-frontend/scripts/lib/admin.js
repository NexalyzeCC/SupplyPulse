/**
 * Shared helpers for the founder scripts (grant-plan, weekly-metrics,
 * launch-check). They use the service-role key, so run them only on a
 * founder's machine, with production env loaded, from the repo root:
 *
 *   netlify dev:exec --context production node supplypulse-frontend/scripts/<script>.js …
 */

const { createClient } = require("@supabase/supabase-js");

function serviceClient() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error(
      "SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set. Run via " +
      "`netlify dev:exec --context production node …` from the repo root.",
    );
  }
  return createClient(url, key, { auth: { persistSession: false } });
}

/** Every auth user (paged; fine at our scale). */
async function listAllUsers(supabase) {
  const users = [];
  const perPage = 1000;
  for (let page = 1; ; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage });
    if (error) throw error;
    users.push(...data.users);
    if (data.users.length < perPage) break;
  }
  return users;
}

async function findUserByEmail(supabase, email) {
  const wanted = String(email).trim().toLowerCase();
  const users = await listAllUsers(supabase);
  return users.find((u) => (u.email ?? "").toLowerCase() === wanted) ?? null;
}

/** All rows of `table` (paged past PostgREST's 1000-row cap). */
async function selectAll(supabase, table, columns, build = (q) => q) {
  const rows = [];
  const size = 1000;
  for (let from = 0; ; from += size) {
    const { data, error } = await build(supabase.from(table).select(columns)).range(from, from + size - 1);
    if (error) throw error;
    rows.push(...(data ?? []));
    if (!data || data.length < size) break;
  }
  return rows;
}

module.exports = { serviceClient, listAllUsers, findUserByEmail, selectAll };
