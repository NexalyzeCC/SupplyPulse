/**
 * Constant-time secret comparison.
 *
 * `a === b` returns as soon as a character differs, so response timing can
 * leak how much of a guessed secret was right. Hashing both sides first gives
 * equal-length buffers for crypto.timingSafeEqual.
 */

const crypto = require("crypto");

function digest(value) {
  return crypto.createHash("sha256").update(String(value), "utf8").digest();
}

function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  return crypto.timingSafeEqual(digest(a), digest(b)) && a.length === b.length;
}

/** True when the request carries the X-Scheduled-Secret for internal calls. */
function hasScheduledSecret(event) {
  const secret = process.env.SCHEDULED_SECRET;
  if (!secret) return false; // not configured — never trust
  const header =
    event?.headers?.["x-scheduled-secret"] ??
    event?.headers?.["X-Scheduled-Secret"] ??
    "";
  return safeEqual(String(header), secret);
}

module.exports = { safeEqual, hasScheduledSecret };
