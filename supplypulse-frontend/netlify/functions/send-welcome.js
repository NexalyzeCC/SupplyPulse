/**
 * /.netlify/functions/send-welcome
 *
 * POST — sends the welcome email to the authenticated user, once ever
 * (dedupe key welcome:<userId>). Called by the /confirm and /callback auth
 * routes after a successful email confirmation; safe to call repeatedly.
 *
 * Skips users whose email isn't confirmed yet, or who signed up more than
 * WELCOME_WINDOW_DAYS ago (so long-standing accounts never get one).
 */

const { verifyUser } = require("./lib/auth");
const { HEADERS, preflight } = require("./lib/cors");
const { enforceRateLimit, LIMITS } = require("./lib/rate-limit");
const { sendEmail } = require("./lib/email");
const { welcomeEmail } = require("./lib/email-templates");
const { captureError } = require("./lib/sentry");

const WELCOME_WINDOW_DAYS = 7;

function json(statusCode, body) {
  return {
    statusCode,
    headers: { ...HEADERS, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  };
}

/** Pure eligibility check (exported for tests). */
function isWelcomeEligible(user, now = Date.now()) {
  if (!user?.email || !user.email_confirmed_at || !user.created_at) return false;
  const ageMs = now - new Date(user.created_at).getTime();
  return ageMs >= 0 && ageMs <= WELCOME_WINDOW_DAYS * 24 * 60 * 60 * 1000;
}

exports.handler = async (event) => {
  const pre = preflight(event);
  if (pre) return pre;
  if (event.httpMethod !== "POST") {
    return { statusCode: 405, headers: HEADERS, body: "Method Not Allowed" };
  }

  const { user, error: authError } = await verifyUser(event);
  if (!user) return json(401, { error: authError ?? "Unauthorized" });

  const limited = await enforceRateLimit(`u:${user.id}:send-welcome`, LIMITS.welcome);
  if (limited) return limited;

  try {
    if (!isWelcomeEligible(user)) return json(200, { status: "not_eligible" });

    const { subject, html, text } = welcomeEmail();
    const res = await sendEmail({
      to: user.email,
      subject,
      html,
      text,
      kind: "welcome",
      userId: user.id,
      dedupeKey: `welcome:${user.id}`,
    });
    return json(200, { status: res.status });
  } catch (err) {
    captureError(err, { fn: "send-welcome", userId: user.id });
    return json(500, { error: "Could not send welcome email" });
  }
};

exports.isWelcomeEligible = isWelcomeEligible;
