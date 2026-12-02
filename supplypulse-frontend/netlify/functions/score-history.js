/**
 * GET /.netlify/functions/score-history?supplierId={id}
 *
 * Returns the score trajectory for a single supplier (newest 30 rows,
 * ordered ascending so charts render left-to-right).
 *
 * Auth: Bearer token required.
 * Ownership: confirms the supplier belongs to the authenticated user before
 * returning any data.
 *
 * Response: Array<{ id, score, direction, summary, created_at }>
 */

const { createClient } = require("@supabase/supabase-js");
const { verifyUser }   = require("./lib/auth");
const { preflight }    = require("./lib/cors");
const { json, methodNotAllowed, isUuid, serverError } = require("./lib/http");
const { enforceRateLimit, LIMITS } = require("./lib/rate-limit");

exports.handler = async (event) => {
  const pre = preflight(event);
  if (pre) return pre;

  if (event.httpMethod !== "GET") return methodNotAllowed();

  // ── Auth ───────────────────────────────────────────────────────────────────
  const { user, error: authError } = await verifyUser(event);
  if (!user) {
    return json(401, { error: authError ?? "Unauthorized" });
  }

  const limited = await enforceRateLimit(`u:${user.id}:score-history`, LIMITS.default);
  if (limited) return limited;

  // ── Input ──────────────────────────────────────────────────────────────────
  const supplierId = event.queryStringParameters?.supplierId;
  if (!isUuid(supplierId)) {
    return json(400, { error: "supplierId query param must be a valid id" });
  }

  const supabase = createClient(
    process.env.SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    { auth: { persistSession: false } },
  );

  try {
    // ── Ownership check ───────────────────────────────────────────────────────
    const { data: supplier, error: supplierErr } = await supabase
      .from("suppliers")
      .select("id")
      .eq("id", supplierId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (supplierErr) throw supplierErr;
    if (!supplier) {
      return json(404, { error: "Supplier not found" });
    }

    // ── Fetch score history ───────────────────────────────────────────────────
    const { data, error } = await supabase
      .from("supplier_scores")
      .select("id, score, direction, summary, created_at")
      .eq("supplier_id", supplierId)
      .order("created_at", { ascending: true }) // ascending for chart x-axis
      .limit(30);

    if (error) throw error;

    return json(200, data ?? []);
  } catch (err) {
    return serverError(err, { fn: "score-history", supplierId, userId: user.id });
  }
};
