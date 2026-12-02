/**
 * /.netlify/functions/alert-recipients
 *
 * GET    — list the authenticated user's alert destinations
 * POST   — add one   { channel, destination, supplier_id? }
 *          or resend  { action: "resend_verification", id }
 * PATCH  — toggle    { id, enabled }
 * DELETE — remove    ?id=<uuid>
 *
 * Email destinations other than the account's own address must be verified
 * (link handled by alert-recipient-verify.js) before sendAlert uses them.
 * Slack webhooks and the account email are verified on creation.
 *
 * Auth: Bearer token required. user_id always comes from the verified JWT —
 * the client must never supply it.
 */

const { createClient } = require("@supabase/supabase-js");
const { verifyUser }   = require("./lib/auth");
const { preflight } = require("./lib/cors");
const { sanitizeText, sanitizeSlackWebhook } = require("./lib/sanitize");
const { captureError } = require("./lib/sentry");
const { sendEmail, generateToken, hashToken, appUrl } = require("./lib/email");
const { recipientVerifyEmail } = require("./lib/email-templates");
const {
  json,
  methodNotAllowed,
  parseJsonBody,
  isUuid,
  serverError,
} = require("./lib/http");
const { enforceRateLimit, LIMITS } = require("./lib/rate-limit");
const { RecipientCreate, RecipientResend, RecipientToggle } = require("./lib/schemas");

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Never return verify_token_hash to the browser.
const PUBLIC_COLUMNS =
  "id, supplier_id, channel, destination, enabled, verified_at, verify_sent_at, created_at";

const RESEND_COOLDOWN_MS     = 10 * 60 * 1000;       // 10 minutes
const VERIFY_TTL_MS          = 7 * 24 * 60 * 60 * 1000; // 7 days
const MAX_PENDING_PER_USER   = 5; // unverified email destinations — limits abuse

// ─── Pure helpers (exported for tests) ───────────────────────────────────────

/** True when no verification email was sent in the last 10 minutes. */
function canResendVerification(verifySentAt, now = Date.now()) {
  if (!verifySentAt) return true;
  return now - new Date(verifySentAt).getTime() >= RESEND_COOLDOWN_MS;
}

/** True when the verification link (sent at verifySentAt) is older than 7 days. */
function isVerificationExpired(verifySentAt, now = Date.now()) {
  if (!verifySentAt) return true;
  return now - new Date(verifySentAt).getTime() > VERIFY_TTL_MS;
}

function verifyLink(id, token) {
  const qs = new URLSearchParams({ id, token }).toString();
  return `${appUrl()}/api/alert-recipient-verify?${qs}`;
}

// ─── Handler plumbing ────────────────────────────────────────────────────────

function getServiceClient() {
  return createClient(
    process.env.SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    { auth: { persistSession: false } },
  );
}

/** Store a fresh token hash and email the link. @returns {Promise<boolean>} sent? */
async function issueVerification(supabase, row, user) {
  const token = generateToken();
  const { error } = await supabase
    .from("alert_recipients")
    .update({ verify_token_hash: hashToken(token), verify_sent_at: new Date().toISOString() })
    .eq("id", row.id)
    .eq("user_id", user.id);
  if (error) throw error;

  const { subject, html, text } = recipientVerifyEmail({
    ownerEmail: user.email,
    verifyUrl: verifyLink(row.id, token),
  });
  const res = await sendEmail({
    to: row.destination,
    subject,
    html,
    text,
    kind: "recipient_verify",
    userId: user.id,
  });
  return res.status === "sent";
}

// ─── Handler ─────────────────────────────────────────────────────────────────

exports.handler = async (event) => {
  const pre = preflight(event);
  if (pre) return pre;

  const { user, error: authError } = await verifyUser(event);
  if (!user) return json(401, { error: authError ?? "Unauthorized" });

  const limited = await enforceRateLimit(`u:${user.id}:alert-recipients`, LIMITS.default);
  if (limited) return limited;

  const supabase = getServiceClient();
  const method   = event.httpMethod;

  try {
    // ── GET ────────────────────────────────────────────────────────────────
    if (method === "GET") {
      const { data, error } = await supabase
        .from("alert_recipients")
        .select(PUBLIC_COLUMNS)
        .eq("user_id", user.id)
        .order("created_at", { ascending: true });

      if (error) throw error;
      return json(200, data ?? []);
    }

    // ── POST ───────────────────────────────────────────────────────────────
    if (method === "POST") {
      const raw = parseJsonBody(event);
      if (raw.response) return raw.response;

      // ── Resend verification ──
      if (raw.data?.action === "resend_verification") {
        const parsed = RecipientResend.safeParse(raw.data);
        if (!parsed.success) return json(400, { error: "id must be a valid id" });
        const body = parsed.data;

        const { data: row } = await supabase
          .from("alert_recipients")
          .select("id, channel, destination, verified_at, verify_sent_at")
          .eq("id", body.id)
          .eq("user_id", user.id)
          .maybeSingle();

        if (!row) return json(404, { error: "Recipient not found" });
        if (row.channel !== "email") return json(400, { error: "Only email destinations need verification" });
        if (row.verified_at) return json(409, { error: "Already verified" });
        if (!canResendVerification(row.verify_sent_at)) {
          return json(429, { error: "A verification email was sent recently. Try again in a few minutes." });
        }

        const sent = await issueVerification(supabase, row, user);
        if (!sent) return json(502, { error: "Could not send the verification email. Try again later." });
        return json(200, { ok: true });
      }

      // ── Add destination ──
      const addLimited = await enforceRateLimit(`u:${user.id}:alert-recipients:add`, LIMITS.addRecipient);
      if (addLimited) return addLimited;

      const parsed = RecipientCreate.safeParse(raw.data);
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        return json(400, { error: `${issue.path.join(".") || "body"}: ${issue.message}` });
      }
      const { channel, destination, supplier_id } = parsed.data;

      let clean;
      if (channel === "email") {
        clean = sanitizeText(destination, 254);
        if (!EMAIL_RE.test(clean)) {
          return json(400, { error: "destination must be a valid email address" });
        }
      } else {
        clean = sanitizeSlackWebhook(destination);
        if (!clean) {
          return json(400, {
            error: "destination must be a Slack incoming webhook URL (https://hooks.slack.com/services/…)",
          });
        }
      }

      // If scoped to a supplier, prove the user owns it.
      if (supplier_id) {
        const { data: owned } = await supabase
          .from("suppliers")
          .select("id")
          .eq("id", supplier_id)
          .eq("user_id", user.id)
          .maybeSingle();
        if (!owned) return json(404, { error: "Supplier not found" });
      }

      const isOwnEmail =
        channel === "email" && clean.toLowerCase() === (user.email ?? "").toLowerCase();
      const needsVerification = channel === "email" && !isOwnEmail;

      if (needsVerification) {
        const { count } = await supabase
          .from("alert_recipients")
          .select("id", { count: "exact", head: true })
          .eq("user_id", user.id)
          .eq("channel", "email")
          .is("verified_at", null);
        if ((count ?? 0) >= MAX_PENDING_PER_USER) {
          return json(429, {
            error: `You have ${MAX_PENDING_PER_USER} unverified email destinations. Verify or remove some first.`,
          });
        }
      }

      const { data, error } = await supabase
        .from("alert_recipients")
        .insert({
          user_id:     user.id,
          supplier_id: supplier_id ?? null,
          channel,
          destination: clean,
          verified_at: needsVerification ? null : new Date().toISOString(),
        })
        .select(PUBLIC_COLUMNS)
        .single();

      if (error) {
        if (error.code === "23505") {
          return json(409, { error: "That destination is already configured" });
        }
        throw error;
      }

      let verificationSent = false;
      if (needsVerification) {
        try {
          verificationSent = await issueVerification(supabase, data, user);
        } catch (err) {
          captureError(err, { fn: "alert-recipients", step: "issueVerification", userId: user.id });
        }
      }

      return json(201, { ...data, verification_sent: verificationSent });
    }

    // ── PATCH ──────────────────────────────────────────────────────────────
    if (method === "PATCH") {
      const parsed = parseJsonBody(event, RecipientToggle);
      if (parsed.response) return parsed.response;
      const { id, enabled } = parsed.data;

      const { data, error } = await supabase
        .from("alert_recipients")
        .update({ enabled })
        .eq("id", id)
        .eq("user_id", user.id)     // ownership enforced here, not by RLS
        .select(PUBLIC_COLUMNS)
        .maybeSingle();

      if (error) throw error;
      if (!data)  return json(404, { error: "Recipient not found" });
      return json(200, data);
    }

    // ── DELETE ─────────────────────────────────────────────────────────────
    if (method === "DELETE") {
      const id = event.queryStringParameters?.id;
      if (!isUuid(id)) return json(400, { error: "id query param must be a valid id" });

      const { error } = await supabase
        .from("alert_recipients")
        .delete()
        .eq("id", id)
        .eq("user_id", user.id);

      if (error) throw error;
      return json(200, { ok: true });
    }

    return methodNotAllowed();
  } catch (err) {
    return serverError(err, { fn: "alert-recipients", method, userId: user.id });
  }
};

exports.canResendVerification = canResendVerification;
exports.isVerificationExpired = isVerificationExpired;
exports.verifyLink = verifyLink;
