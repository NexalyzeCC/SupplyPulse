/**
 * Centralised input sanitisation for prompt injection defence.
 *
 * Every string that flows from a user, a search result, or any external
 * source into an LLM prompt should pass through one of these helpers first.
 *
 * Strategy:
 *   • Strip the characters that break our XML-tagged prompt structure (<, >).
 *   • Strip markdown code fences that could be used to escape into a code
 *     block and inject instructions.
 *   • Drop NULL bytes (some models / loggers handle these badly).
 *   • Normalise whitespace and Unicode (NFKC collapses look-alikes like
 *     full-width chars or zero-width spaces into a canonical form).
 *   • Hard length cap to limit how much an attacker can stuff into a prompt.
 */

function sanitizeText(input, max = 200) {
  return String(input ?? "")
    .normalize("NFKC")
    .replace(/[<>]/g, "")             // strip angle brackets (XML breakers)
    .replace(/```/g, "")              // strip markdown code fences
    .replace(/\u0000/g, "")           // null bytes
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

// Letters, combining marks and digits in any script ("Société Générale",
// "华为", "ශ්‍රී ලංකා"), the zero-width (non-)joiners Sinhala and Indic
// spellings need, and the punctuation company names use: - . , & ( ) _ ' ’ / +
// (A/S, Levi's, C+A). Double quotes stay out: the name is quoted in search
// queries and in a prompt attribute.
const SUPPLIER_NAME_DISALLOWED = /[^\p{L}\p{M}\p{N}\s‌‍\-.,&()_'’/+]/gu;

function sanitizeSupplierName(name) {
  return sanitizeText(name, 100)
    .replace(SUPPLIER_NAME_DISALLOWED, "")
    .replace(/\s+/g, " ")
    .trim();
}

function sanitizeUrl(url) {
  try {
    const u = new URL(url);
    if (!["http:", "https:"].includes(u.protocol)) return null;
    return u.toString().slice(0, 500);
  } catch {
    return null;
  }
}

// Matches the CHECK constraints in migration 0008.
const SLACK_WEBHOOK_RE = /^https:\/\/hooks\.slack\.com\/services\/[A-Za-z0-9/_-]+$/;

/**
 * Slack incoming-webhook URLs only. Our servers POST to this URL, so any
 * other host (internal IPs, cloud metadata, arbitrary sites) would be SSRF.
 * @returns {string|null}
 */
function sanitizeSlackWebhook(url) {
  if (typeof url !== "string") return null;
  const trimmed = url.trim();
  if (trimmed.length > 500) return null;
  let u;
  try {
    u = new URL(trimmed);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || u.hostname !== "hooks.slack.com") return null;
  if (u.port || u.username || u.password || u.search || u.hash) return null;
  const clean = `https://hooks.slack.com${u.pathname}`;
  return SLACK_WEBHOOK_RE.test(clean) ? clean : null;
}

module.exports = {
  sanitizeText,
  sanitizeSupplierName,
  sanitizeUrl,
  sanitizeSlackWebhook,
  SLACK_WEBHOOK_RE,
};
