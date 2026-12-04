const crypto = require("node:crypto");
const { createClient } = require("@supabase/supabase-js");
const { Resend } = require("resend");
const { captureError } = require("./sentry");
const { logEvent } = require("./logger");
const { appUrl } = require("./email-layout");

// Must match the CHECK constraint on email_log.kind (migrations 0007, 0017).
const KINDS = new Set([
  "alert",
  "recipient_verify",
  "welcome",
  "digest",
  "plan_changed",
  "account_deleted",
  "monthly_report",      // migration 0017
  "onboarding_reminder", // migration 0017
]);

const DEFAULT_DAILY_BUDGET = 100; // Resend free plan: 100 emails/day
const LOW_PRIORITY_RESERVE = 30;  // headroom kept for alerts + Supabase auth mail
const DEFAULT_FROM = "SupplyPulse <onboarding@resend.dev>";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RATE_LIMIT_RETRY_MS = 1100; // Resend default limit is 2 requests/second

// ─── Config helpers ──────────────────────────────────────────────────────────

let warnedFallbackFrom = false;

function defaultFrom() {
  if (process.env.EMAIL_FROM) return process.env.EMAIL_FROM;
  // onboarding@resend.dev only delivers to the Resend account owner, so in
  // production every other recipient silently gets nothing.
  if (!warnedFallbackFrom) {
    warnedFallbackFrom = true;
    console.warn(
      "[email] EMAIL_FROM is not set — using onboarding@resend.dev, which only " +
      "delivers to the Resend account owner. Set a verified supplypulse.online sender.",
    );
    captureError(new Error("EMAIL_FROM not set; using Resend test sender"), { fn: "email" });
  }
  return DEFAULT_FROM;
}

function dailyBudget() {
  const n = Number.parseInt(process.env.EMAIL_DAILY_BUDGET ?? "", 10);
  return Number.isFinite(n) && n > 0 ? n : DEFAULT_DAILY_BUDGET;
}

/** ISO timestamp of 00:00 UTC on the given day (Resend's quota resets then). */
function utcDayStartIso(now = new Date()) {
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  ).toISOString();
}

/** Only low-priority mail is ever held back by the budget guard. */
function shouldSkipForBudget({ priority, sentToday, budget }) {
  if (priority !== "low") return false;
  return sentToday >= Math.max(0, budget - LOW_PRIORITY_RESERVE);
}

/** "jane.doe@example.com" → "ja***@example.com" — keeps addresses out of logs. */
function maskEmail(addr) {
  const [local = "", domain = ""] = String(addr ?? "").split("@");
  return `${local.slice(0, 2)}***@${domain}`;
}

// ─── Signed tokens (stateless links, e.g. unsubscribe) ───────────────────────

function tokenSecret() {
  const secret = process.env.EMAIL_TOKEN_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("EMAIL_TOKEN_SECRET must be set (at least 32 characters)");
  }
  return secret;
}

function hmac(data) {
  return crypto.createHmac("sha256", tokenSecret()).update(data).digest("base64url");
}

/**
 * @param {string} purpose  e.g. "unsubscribe" — a token for one purpose is
 *                          rejected for any other.
 * @param {unknown} data    JSON-serialisable payload (e.g. { userId }).
 * @param {number} ttlSeconds
 * @returns {string} "<payload>.<signature>", URL-safe.
 */
function signToken(purpose, data, ttlSeconds) {
  const body = Buffer.from(
    JSON.stringify({
      p: purpose,
      d: data,
      exp: Math.floor(Date.now() / 1000) + ttlSeconds,
    }),
  ).toString("base64url");
  return `${body}.${hmac(body)}`;
}

/** @returns {unknown|null} the signed data, or null if invalid/expired/wrong purpose. */
function verifyToken(token, purpose) {
  if (typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  const [body, sig] = parts;

  const given = Buffer.from(sig);
  const expected = Buffer.from(hmac(body));
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) {
    return null;
  }

  let payload;
  try {
    payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  if (payload?.p !== purpose) return null;
  if (typeof payload.exp !== "number" || payload.exp < Math.floor(Date.now() / 1000)) {
    return null;
  }
  return payload.d ?? null;
}

// ─── Random single-use tokens (stored hashed, e.g. recipient verification) ───

function generateToken() {
  return crypto.randomBytes(32).toString("base64url");
}

/** sha256 hex. Store this, never the raw token. */
function hashToken(token) {
  return crypto.createHash("sha256").update(String(token)).digest("hex");
}

/** Constant-time check of a raw token against a stored hash. */
function tokensMatch(token, storedHash) {
  if (!token || !storedHash) return false;
  const a = Buffer.from(hashToken(token), "hex");
  const b = Buffer.from(String(storedHash), "hex");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// ─── Clients (lazy, so requiring this module never needs env) ────────────────

let _supabase = null;
function getServiceClient() {
  if (!_supabase) {
    _supabase = createClient(
      process.env.SUPABASE_URL,
      process.env.SUPABASE_SERVICE_ROLE_KEY,
      { auth: { persistSession: false } },
    );
  }
  return _supabase;
}

let _resend = null;
function getResend() {
  if (!_resend) _resend = new Resend(process.env.RESEND_API_KEY);
  return _resend;
}

// ─── Sending ─────────────────────────────────────────────────────────────────

/** Today's pending + sent rows, or null if the count failed. */
async function countSentToday(supabase) {
  const { count, error } = await supabase
    .from("email_log")
    .select("id", { count: "exact", head: true })
    .in("status", ["pending", "sent"])
    .gte("created_at", utcDayStartIso());
  if (error) {
    console.warn("[email] budget count failed:", error.message);
    return null;
  }
  return count ?? 0;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Resend v4 returns { data, error } instead of throwing. Normalise thrown
 * errors into the same shape and retry once when rate limited.
 */
async function sendWithRetry(resend, payload, retryDelayMs) {
  for (let attempt = 0; ; attempt++) {
    let res;
    try {
      res = await resend.emails.send(payload);
    } catch (err) {
      res = { data: null, error: { name: "exception", message: err?.message ?? String(err) } };
    }
    const rateLimited = res?.error?.name === "rate_limit_exceeded";
    if (!rateLimited || attempt >= 1) return res ?? { data: null, error: { name: "empty", message: "No response" } };
    await sleep(retryDelayMs);
  }
}

/**
 * Send one email to one recipient. Never throws.
 *
 * @param {{
 *   to: string, subject: string, html: string, text?: string,
 *   kind: "alert"|"recipient_verify"|"welcome"|"digest"|"plan_changed"|"account_deleted"
 *         |"monthly_report"|"onboarding_reminder",
 *   userId?: string|null,     // owner, for email_log
 *   dedupeKey?: string|null,  // same key → sent at most once
 *   from?: string, replyTo?: string,
 *   headers?: Record<string,string>,
 *   priority?: "normal"|"low" // low = skipped near the daily budget
 * }} msg
 * @param {{ supabase?: object, resend?: object, retryDelayMs?: number }} [deps]
 *   Injection points for tests.
 * @returns {Promise<
 *   | { status: "sent", id: string|null }
 *   | { status: "duplicate" }
 *   | { status: "skipped", reason: "no_api_key"|"daily_budget" }
 *   | { status: "failed", error: string }
 * >}
 */
async function sendEmail(msg, deps = {}) {
  const {
    to, subject, html, text, kind,
    userId = null, dedupeKey = null,
    from, replyTo, headers,
    priority = "normal",
  } = msg ?? {};
  const logCtx = { kind, to: maskEmail(to), dedupe_key: dedupeKey ?? undefined };

  let supabase = null;
  let logId = null;

  try {
    if (!KINDS.has(kind)) throw new Error(`Unknown email kind: ${kind}`);
    if (typeof to !== "string" || !EMAIL_RE.test(to)) throw new Error("Invalid recipient address");
    if (!subject || !html) throw new Error("subject and html are required");

    if (!deps.resend && !process.env.RESEND_API_KEY) {
      logEvent("email_skipped", { ...logCtx, reason: "no_api_key" });
      return { status: "skipped", reason: "no_api_key" };
    }

    supabase = deps.supabase ?? getServiceClient();
    const resend = deps.resend ?? getResend();

    // 1. Budget guard (low priority only)
    if (priority === "low") {
      const sentToday = await countSentToday(supabase);
      if (
        sentToday === null ||
        shouldSkipForBudget({ priority, sentToday, budget: dailyBudget() })
      ) {
        await supabase.from("email_log").insert({
          user_id: userId, kind, to_email: to, status: "skipped", error: "daily_budget",
        });
        logEvent("email_skipped", { ...logCtx, reason: "daily_budget", sent_today: sentToday });
        return { status: "skipped", reason: "daily_budget" };
      }
    }

    // 2. Claim the dedupe key
    const { data: row, error: claimErr } = await supabase
      .from("email_log")
      .insert({ user_id: userId, kind, to_email: to, dedupe_key: dedupeKey, status: "pending" })
      .select("id")
      .single();

    if (claimErr?.code === "23505") {
      logEvent("email_duplicate", logCtx);
      return { status: "duplicate" };
    }
    if (claimErr) {
      // Logging is down. Still send: a missed alert is worse than a rare duplicate.
      console.warn("[email] email_log insert failed, sending unlogged:", claimErr.message);
      captureError(new Error(`email_log insert: ${claimErr.message}`), { fn: "sendEmail", kind });
    }
    logId = row?.id ?? null;

    // 3. Send
    const res = await sendWithRetry(
      resend,
      { from: from || defaultFrom(), to: [to], subject, html, text, replyTo, headers },
      deps.retryDelayMs ?? RATE_LIMIT_RETRY_MS,
    );

    if (res.error) {
      const message = String(res.error.message || res.error.name || "send failed").slice(0, 500);
      if (logId) {
        await supabase.from("email_log").update({ status: "failed", error: message }).eq("id", logId);
      }
      logEvent("email_failed", { ...logCtx, error: message });
      captureError(new Error(`Resend: ${message}`), { fn: "sendEmail", kind });
      return { status: "failed", error: message };
    }

    const resendId = res.data?.id ?? null;
    if (logId) {
      await supabase.from("email_log").update({ status: "sent", resend_id: resendId }).eq("id", logId);
    }
    logEvent("email_sent", { ...logCtx, resend_id: resendId });
    return { status: "sent", id: resendId };
  } catch (err) {
    const message = err?.message ?? String(err);
    // Release the dedupe key if we had claimed it.
    if (logId && supabase) {
      try {
        await supabase.from("email_log").update({ status: "failed", error: message.slice(0, 500) }).eq("id", logId);
      } catch { /* best effort */ }
    }
    logEvent("email_failed", { ...logCtx, error: message });
    captureError(err, { fn: "sendEmail", kind });
    return { status: "failed", error: message };
  }
}

module.exports = {
  // sending
  sendEmail,
  KINDS,
  defaultFrom,
  appUrl,
  // budget
  dailyBudget,
  shouldSkipForBudget,
  utcDayStartIso,
  LOW_PRIORITY_RESERVE,
  // tokens
  signToken,
  verifyToken,
  generateToken,
  hashToken,
  tokensMatch,
  // misc
  maskEmail,
};