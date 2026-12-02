/**
 * /.netlify/functions/alert-recipient-verify  (public — no login)
 *
 * The link in a recipient-verification email lands here.
 *   GET  ?id&token → confirmation page with a "Confirm" button
 *   POST id, token → marks the alert recipient verified
 *
 * Two steps on purpose: mail security scanners pre-open (GET) links, and a
 * GET that verified directly would let a scanner opt the address in.
 * The recipient is often not the account owner, so this returns standalone
 * HTML pages instead of redirecting into the (login-protected) app.
 */

const { createClient } = require("@supabase/supabase-js");
const { tokensMatch, appUrl } = require("./lib/email");
const { esc } = require("./lib/email-layout");
const { page, p, postButton, formParams } = require("./lib/html-page");
const { captureError } = require("./lib/sentry");
const { enforceRateLimit, LIMITS } = require("./lib/rate-limit");
const { clientIp } = require("./lib/http");
const { isVerificationExpired } = require("./alert-recipients");

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function getServiceClient() {
  return createClient(
    process.env.SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    { auth: { persistSession: false } },
  );
}

const INVALID = () =>
  page(400, "Link invalid or expired",
    p("This verification link is invalid or has expired. Ask the person who added you to send a new one."));

/** Load the row and check the token. @returns {{ row?: object, response?: object }} */
async function checkLink(supabase, id, token) {
  if (!id || !token || !UUID_RE.test(id)) return { response: INVALID() };

  const { data: row, error } = await supabase
    .from("alert_recipients")
    .select("id, destination, verified_at, verify_token_hash, verify_sent_at")
    .eq("id", id)
    .maybeSingle();

  if (error) throw error;
  if (!row) return { response: INVALID() };
  if (row.verified_at) {
    return { response: page(200, "Already confirmed", p("This address already receives SupplyPulse alerts.")) };
  }
  if (!tokensMatch(token, row.verify_token_hash) || isVerificationExpired(row.verify_sent_at)) {
    return { response: INVALID() };
  }
  return { row };
}

exports.handler = async (event) => {
  const method = event.httpMethod;
  if (method !== "GET" && method !== "POST") {
    return { statusCode: 405, body: "Method Not Allowed" };
  }

  // Public link endpoint: limit per IP so tokens can't be brute-forced.
  const limited = await enforceRateLimit(`ip:${clientIp(event)}:alert-recipient-verify`, LIMITS.publicLink);
  if (limited) return limited;

  try {
    const supabase = getServiceClient();
    let id;
    let token;
    if (method === "GET") {
      ({ id, token } = event.queryStringParameters ?? {});
    } else {
      const form = formParams(event);
      id = form.get("id");
      token = form.get("token");
    }

    const { row, response } = await checkLink(supabase, id, token);
    if (response) return response;

    // ── GET: show the confirm button ──
    if (method === "GET") {
      return page(200, "Confirm alert emails",
        p(`Start receiving SupplyPulse supplier risk alerts at <strong>${esc(row.destination)}</strong>?`) +
        postButton("/api/alert-recipient-verify", { id, token }, "Confirm"));
    }

    // ── POST: verify (only if still unverified — idempotent under double submit) ──
    const { error } = await supabase
      .from("alert_recipients")
      .update({ verified_at: new Date().toISOString(), verify_token_hash: null })
      .eq("id", row.id)
      .is("verified_at", null);
    if (error) throw error;

    return page(200, "You're all set",
      p(`<strong>${esc(row.destination)}</strong> will now receive SupplyPulse supplier risk alerts.`) +
      p(`<a href="${esc(appUrl())}" style="color:#2563eb">Learn about SupplyPulse</a>`));
  } catch (err) {
    captureError(err, { fn: "alert-recipient-verify" });
    console.error("[alert-recipient-verify]", err);
    return page(500, "Something went wrong", p("Please try the link again in a moment."));
  }
};
