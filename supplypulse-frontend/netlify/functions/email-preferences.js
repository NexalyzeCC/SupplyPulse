/**
 * /.netlify/functions/email-preferences
 *
 * GET — { digest: "off"|"weekly"|"daily", dailyAllowed: boolean, monthlyReport: boolean }
 *       `digest` is what the user actually receives (daily falls back to
 *       weekly on the free plan); no stored row means the defaults (weekly,
 *       monthly report on).
 * PUT — { digest?, monthlyReport? } to change either. "daily" requires a paid plan.
 *
 * Auth: Bearer token required.
 */

const { createClient } = require("@supabase/supabase-js");
const { verifyUser } = require("./lib/auth");
const { HEADERS, preflight } = require("./lib/cors");
const { enforceRateLimit, LIMITS } = require("./lib/rate-limit");
const { parseJsonBody } = require("./lib/http");
const { captureError } = require("./lib/sentry");
const { DIGEST_OPTIONS, dailyAllowed, digestFrequency } = require("./lib/digest");
const { loadPlan } = require("./lib/plan");

function json(statusCode, body) {
  return {
    statusCode,
    headers: { ...HEADERS, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  };
}

function getServiceClient() {
  return createClient(
    process.env.SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    { auth: { persistSession: false } },
  );
}

async function userTier(supabase, userId) {
  return (await loadPlan(supabase, userId)).tier;
}

exports.handler = async (event) => {
  const pre = preflight(event);
  if (pre) return pre;

  const { user, error: authError } = await verifyUser(event);
  if (!user) return json(401, { error: authError ?? "Unauthorized" });

  const limited = await enforceRateLimit(`u:${user.id}:email-preferences`, LIMITS.default);
  if (limited) return limited;

  const supabase = getServiceClient();

  try {
    const tier = await userTier(supabase, user.id);
    const allowDaily = dailyAllowed(tier);

    if (event.httpMethod === "GET") {
      const { data, error } = await supabase
        .from("email_preferences")
        .select("digest, monthly_report")
        .eq("user_id", user.id)
        .maybeSingle();
      if (error) throw error;
      return json(200, {
        digest: digestFrequency(data?.digest, tier),
        dailyAllowed: allowDaily,
        monthlyReport: data?.monthly_report ?? true,
      });
    }

    if (event.httpMethod === "PUT") {
      const parsed = parseJsonBody(event);
      if (parsed.response) return parsed.response;
      const body = parsed.data ?? {};

      const { digest, monthlyReport } = body;
      if (digest === undefined && monthlyReport === undefined) {
        return json(400, { error: "Nothing to change" });
      }
      if (digest !== undefined && !DIGEST_OPTIONS.has(digest)) {
        return json(400, { error: "digest must be off, weekly or daily" });
      }
      if (monthlyReport !== undefined && typeof monthlyReport !== "boolean") {
        return json(400, { error: "monthlyReport must be true or false" });
      }
      if (digest === "daily" && !allowDaily) {
        return json(403, { error: "Daily digests are available on the Teams and Business plans." });
      }

      // Upsert only the columns sent: the other keeps its stored value.
      const row = { user_id: user.id, updated_at: new Date().toISOString() };
      if (digest !== undefined) row.digest = digest;
      if (monthlyReport !== undefined) row.monthly_report = monthlyReport;
      const { data, error } = await supabase
        .from("email_preferences")
        .upsert(row, { onConflict: "user_id" })
        .select("digest, monthly_report")
        .single();
      if (error) throw error;
      return json(200, {
        digest: digestFrequency(data?.digest, tier),
        dailyAllowed: allowDaily,
        monthlyReport: data?.monthly_report ?? true,
      });
    }

    return { statusCode: 405, headers: HEADERS, body: "Method Not Allowed" };
  } catch (err) {
    captureError(err, { fn: "email-preferences", userId: user.id });
    return json(500, { error: "Could not load or save email preferences" });
  }
};
