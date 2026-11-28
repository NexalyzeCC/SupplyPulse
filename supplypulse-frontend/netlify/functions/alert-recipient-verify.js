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
const { captureError } = require("./lib/sentry");
const { isVerificationExpired } = require("./alert-recipients");

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function getServiceClient() {
  return createClient(
    process.env.SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    { auth: { persistSession: false } },
  );
}

function page(statusCode, title, bodyHtml) {
  return {
    statusCode,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer", // keep the token out of Referer headers
      "X-Frame-Options": "DENY",
    },
    body: `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} · SupplyPulse</title></head>
<body style="margin:0;background:#f8fafc;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif">
  <div style="max-width:440px;margin:64px auto;padding:0 16px">
    <div style="background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:32px;text-align:center">
      <p style="margin:0 0 8px;font-size:14px;font-weight:700;color:#2563eb">SupplyPulse</p>
      <h1 style="margin:0 0 12px;font-size:20px;color:#0f172a">${esc(title)}</h1>
      ${bodyHtml}
    </div>
  </div>
</body></html>`,
  };
}

const p = (text) =>
  `<p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#475569">${text}</p>`;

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

function readPostParams(event) {
  const raw = event.isBase64Encoded
    ? Buffer.from(event.body || "", "base64").toString("utf8")
    : event.body || "";
  const params = new URLSearchParams(raw);
  return { id: params.get("id"), token: params.get("token") };
}

exports.handler = async (event) => {
  const method = event.httpMethod;
  if (method !== "GET" && method !== "POST") {
    return { statusCode: 405, body: "Method Not Allowed" };
  }

  try {
    const supabase = getServiceClient();
    const { id, token } =
      method === "GET" ? (event.queryStringParameters ?? {}) : readPostParams(event);

    const { row, response } = await checkLink(supabase, id, token);
    if (response) return response;

    // ── GET: show the confirm button ──
    if (method === "GET") {
      return page(200, "Confirm alert emails",
        p(`Start receiving SupplyPulse supplier risk alerts at <strong>${esc(row.destination)}</strong>?`) +
        `<form method="POST" action="/api/alert-recipient-verify">
           <input type="hidden" name="id" value="${esc(id)}">
           <input type="hidden" name="token" value="${esc(token)}">
           <button type="submit" style="background:#2563eb;color:#fff;border:0;border-radius:8px;padding:10px 20px;font-size:14px;font-weight:600;cursor:pointer">
             Confirm
           </button>
         </form>`);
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
