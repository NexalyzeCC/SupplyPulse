/**
 * /.netlify/functions/actions — the per-supplier action log ("Activity").
 *
 * GET  ?supplierId=…  newest first (max 200).
 * POST { supplierId, subjectType: "signal"|"screening_match"|"supplier",
 *        subjectId?, action, note?, actorName }
 *      records what a person did about a finding. Append-only: there is no
 *      edit or delete (migration 0016 revokes them even from service_role).
 */

const { createClient } = require("@supabase/supabase-js");
const { verifyUser } = require("./lib/auth");
const { preflight } = require("./lib/cors");
const { json, methodNotAllowed, parseJsonBody, isUuid, serverError } = require("./lib/http");
const { enforceRateLimit, LIMITS } = require("./lib/rate-limit");
const { ActionCreate } = require("./lib/schemas");
const { recordAction } = require("./lib/actions");

const ACTION_COLUMNS =
  "id, supplier_id, supplier_name, subject_type, subject_id, subject_label, action, note, actor_name, created_at";

function getServiceClient() {
  return createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });
}

/** Label for the subject, after checking it belongs to this supplier. null = not found. */
async function subjectLabel(supabase, { subjectType, subjectId, supplierId, userId, supplierName }) {
  if (subjectType === "supplier") return supplierName;
  if (!subjectId) return null;
  if (subjectType === "signal") {
    const { data, error } = await supabase
      .from("supplier_signals").select("summary").eq("id", subjectId).eq("supplier_id", supplierId).maybeSingle();
    if (error) throw error;
    return data ? data.summary : null;
  }
  const { data, error } = await supabase
    .from("screening_matches").select("entry_name, list_id")
    .eq("id", subjectId).eq("supplier_id", supplierId).eq("user_id", userId).maybeSingle();
  if (error) throw error;
  return data ? `${data.entry_name} (${data.list_id})` : null;
}

exports.handler = async (event) => {
  const pre = preflight(event);
  if (pre) return pre;

  const { user, error: authError } = await verifyUser(event);
  if (!user) return json(401, { error: authError ?? "Unauthorized" });

  const limited = await enforceRateLimit(`u:${user.id}:actions`, LIMITS.default);
  if (limited) return limited;

  const supabase = getServiceClient();
  const method = event.httpMethod;

  try {
    if (method === "GET") {
      const supplierId = event.queryStringParameters?.supplierId;
      if (!isUuid(supplierId)) return json(400, { error: "supplierId query param must be a valid id" });
      const { data: supplier, error: sErr } = await supabase
        .from("suppliers").select("id").eq("id", supplierId).eq("user_id", user.id).maybeSingle();
      if (sErr) throw sErr;
      if (!supplier) return json(404, { error: "Supplier not found" });

      const { data, error } = await supabase
        .from("supplier_actions")
        .select(ACTION_COLUMNS)
        .eq("supplier_id", supplierId)
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return json(200, data ?? []);
    }

    if (method === "POST") {
      const parsed = parseJsonBody(event, ActionCreate);
      if (parsed.response) return parsed.response;
      const { supplierId, subjectType, subjectId, action, note, actorName } = parsed.data;

      const { data: supplier, error: sErr } = await supabase
        .from("suppliers").select("id, name").eq("id", supplierId).eq("user_id", user.id).maybeSingle();
      if (sErr) throw sErr;
      if (!supplier) return json(404, { error: "Supplier not found" });

      const label = await subjectLabel(supabase, {
        subjectType, subjectId, supplierId, userId: user.id, supplierName: supplier.name,
      });
      if (label === null) return json(404, { error: "Finding not found" });

      const row = await recordAction(supabase, {
        userId: user.id,
        supplierId,
        supplierName: supplier.name,
        subjectType,
        subjectId: subjectType === "supplier" ? null : subjectId,
        subjectLabel: label,
        action,
        note,
        actorName,
      });
      return json(201, row);
    }

    return methodNotAllowed();
  } catch (err) {
    return serverError(err, { fn: "actions", method, userId: user.id });
  }
};
