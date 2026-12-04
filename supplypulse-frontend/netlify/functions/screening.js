/**
 * /.netlify/functions/screening — watchlist screening results and review.
 *
 * GET  ?supplierId=…  matches for one supplier (any status), the lists
 *                     checked and when the supplier was last screened.
 * GET                 the review queue: every pending match on the user's
 *                     suppliers, plus confirmed ones, with supplier names.
 * POST { matchId, decision: "confirmed"|"dismissed", note?, actorName }
 *                     records a person's decision and logs it in the action
 *                     log. A decision can be changed later; each change is
 *                     logged.
 *
 * Every match is a POTENTIAL NAME MATCH, NOT A DETERMINATION.
 * Tables are service-only (migration 0015), so user scoping happens here.
 */

const { createClient } = require("@supabase/supabase-js");
const { verifyUser } = require("./lib/auth");
const { preflight } = require("./lib/cors");
const { json, methodNotAllowed, parseJsonBody, isUuid, serverError } = require("./lib/http");
const { enforceRateLimit, LIMITS } = require("./lib/rate-limit");
const { MatchReview } = require("./lib/schemas");
const { recordAction } = require("./lib/actions");
const { listStatus } = require("./lib/screening/lists");

const MATCH_COLUMNS =
  "id, supplier_id, list_id, entry_external_id, entry_name, matched_name, entry_programs, entry_countries, " +
  "score, status, first_seen_at, last_seen_at, reviewed_at, reviewed_by, review_note";

const DISCLAIMER = "Potential name match, not a determination. A person must confirm or dismiss it.";

function getServiceClient() {
  return createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });
}

async function ownedSupplier(supabase, supplierId, userId) {
  const { data, error } = await supabase
    .from("suppliers")
    .select("id, name, last_screened_at")
    .eq("id", supplierId)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

exports.handler = async (event) => {
  const pre = preflight(event);
  if (pre) return pre;

  const { user, error: authError } = await verifyUser(event);
  if (!user) return json(401, { error: authError ?? "Unauthorized" });

  const limited = await enforceRateLimit(`u:${user.id}:screening`, LIMITS.default);
  if (limited) return limited;

  const supabase = getServiceClient();
  const method = event.httpMethod;

  try {
    if (method === "GET") {
      const supplierId = event.queryStringParameters?.supplierId;
      const lists = await listStatus(supabase);

      if (supplierId !== undefined) {
        if (!isUuid(supplierId)) return json(400, { error: "supplierId must be a valid id" });
        const supplier = await ownedSupplier(supabase, supplierId, user.id);
        if (!supplier) return json(404, { error: "Supplier not found" });
        const { data, error } = await supabase
          .from("screening_matches")
          .select(MATCH_COLUMNS)
          .eq("supplier_id", supplierId)
          .eq("user_id", user.id)
          .order("score", { ascending: false });
        if (error) throw error;
        return json(200, { disclaimer: DISCLAIMER, lastScreenedAt: supplier.last_screened_at, lists, matches: data ?? [] });
      }

      const { data, error } = await supabase
        .from("screening_matches")
        .select(`${MATCH_COLUMNS}, suppliers ( name, country )`)
        .eq("user_id", user.id)
        .in("status", ["pending", "confirmed"])
        .order("last_seen_at", { ascending: false })
        .limit(500);
      if (error) throw error;
      const matches = (data ?? []).map(({ suppliers, ...m }) => ({
        ...m,
        supplier_name: suppliers?.name ?? null,
        supplier_country: suppliers?.country ?? null,
      }));
      return json(200, { disclaimer: DISCLAIMER, lists, matches });
    }

    if (method === "POST") {
      const parsed = parseJsonBody(event, MatchReview);
      if (parsed.response) return parsed.response;
      const { matchId, decision, note, actorName } = parsed.data;

      const { data: match, error: mErr } = await supabase
        .from("screening_matches")
        .select("id, supplier_id, list_id, entry_name, status")
        .eq("id", matchId)
        .eq("user_id", user.id)
        .maybeSingle();
      if (mErr) throw mErr;
      if (!match) return json(404, { error: "Match not found" });

      const supplier = await ownedSupplier(supabase, match.supplier_id, user.id);
      if (!supplier) return json(404, { error: "Match not found" });

      const { data: updated, error: uErr } = await supabase
        .from("screening_matches")
        .update({
          status: decision,
          reviewed_at: new Date().toISOString(),
          reviewed_by: actorName,
          review_note: note ?? null,
        })
        .eq("id", matchId)
        .eq("user_id", user.id)
        .select(MATCH_COLUMNS)
        .single();
      if (uErr) throw uErr;

      const action = await recordAction(supabase, {
        userId: user.id,
        supplierId: supplier.id,
        supplierName: supplier.name,
        subjectType: "screening_match",
        subjectId: match.id,
        subjectLabel: `${match.entry_name} (${match.list_id})`,
        action: decision === "confirmed" ? "match_confirmed" : "match_dismissed",
        note,
        actorName,
      });

      return json(200, { match: updated, action });
    }

    return methodNotAllowed();
  } catch (err) {
    return serverError(err, { fn: "screening", method, userId: user.id });
  }
};
