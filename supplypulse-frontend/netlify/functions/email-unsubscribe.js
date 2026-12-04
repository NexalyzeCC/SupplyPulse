/**
 * /.netlify/functions/email-unsubscribe  (public — no login)
 *
 * Turns the score digest (or, for a token with k: "report", the monthly
 * report email) off for the user named in a signed token.
 *   GET  ?token            → page with an "Unsubscribe" button
 *   POST ?token (one-click) or form field `token` → unsubscribes
 *
 * POST covers both the button and RFC 8058 one-click unsubscribe, which mail
 * clients send as POST <List-Unsubscribe URL> with body
 * "List-Unsubscribe=One-Click". GET never changes anything, so link
 * scanners can't unsubscribe people.
 */

const { createClient } = require("@supabase/supabase-js");
const { verifyToken, appUrl } = require("./lib/email");
const { esc } = require("./lib/email-layout");
const { page, p, postButton, formParams } = require("./lib/html-page");
const { captureError } = require("./lib/sentry");
const { enforceRateLimit, LIMITS } = require("./lib/rate-limit");
const { clientIp } = require("./lib/http");

function getServiceClient() {
  return createClient(
    process.env.SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    { auth: { persistSession: false } },
  );
}

const INVALID = () =>
  page(400, "Link invalid",
    p(`This unsubscribe link is invalid. You can change email settings on your ` +
      `<a href="${esc(appUrl())}/profile" style="color:#2563eb">profile page</a>.`));

/** @returns {{ userId: string, kind: "digest"|"report" }|null} from a valid unsubscribe token */
function readToken(token) {
  const data = verifyToken(token, "unsubscribe");
  if (typeof data?.u !== "string") return null;
  return { userId: data.u, kind: data.k === "report" ? "report" : "digest" };
}

const WHAT = {
  digest: { title: "digests", noun: "SupplyPulse score digests", column: { digest: "off" } },
  report: { title: "monthly reports", noun: "the SupplyPulse monthly report email", column: { monthly_report: false } },
};

exports.handler = async (event) => {
  const method = event.httpMethod;
  if (method !== "GET" && method !== "POST") {
    return { statusCode: 405, body: "Method Not Allowed" };
  }

  // Public link endpoint: limit per IP so tokens can't be brute-forced.
  const limited = await enforceRateLimit(`ip:${clientIp(event)}:email-unsubscribe`, LIMITS.publicLink);
  if (limited) return limited;

  try {
    const token =
      event.queryStringParameters?.token ??
      (method === "POST" ? formParams(event).get("token") : null);
    const parsed = readToken(token);
    if (!parsed) return INVALID();
    const { userId } = parsed;
    const what = WHAT[parsed.kind];

    if (method === "GET") {
      return page(200, `Unsubscribe from ${what.title}?`,
        p(`You'll stop receiving ${what.noun}. Risk alerts are not affected.`) +
        postButton("/api/email-unsubscribe", { token }, "Unsubscribe"));
    }

    const supabase = getServiceClient();
    const { error } = await supabase
      .from("email_preferences")
      .upsert(
        { user_id: userId, ...what.column, updated_at: new Date().toISOString() },
        { onConflict: "user_id" },
      );
    // 23503 = the account no longer exists, which is as unsubscribed as it gets.
    if (error && error.code !== "23503") throw error;

    return page(200, "You're unsubscribed",
      p(`You won't receive ${what.noun} anymore. Risk alerts are not affected.`) +
      p(`Changed your mind? Turn ${what.title} back on from your ` +
        `<a href="${esc(appUrl())}/profile" style="color:#2563eb">profile page</a>.`));
  } catch (err) {
    captureError(err, { fn: "email-unsubscribe" });
    console.error("[email-unsubscribe]", err);
    return page(500, "Something went wrong", p("Please try the link again in a moment."));
  }
};
