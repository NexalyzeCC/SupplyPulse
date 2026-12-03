/**
 * Fixed-window rate limiting backed by the hit_rate_limit() Postgres function
 * (migration 0008). Works on any Netlify plan; no extra service needed.
 *
 *   const limited = await enforceRateLimit(`u:${user.id}:suppliers`, LIMITS.default);
 *   if (limited) return limited;   // 429 response
 *
 * Fails open: if the database call errors (e.g. migration not applied yet),
 * the request is allowed and the error is reported — a limiter outage must
 * not take the whole API down. Set RATE_LIMIT_DISABLED=1 to skip (tests).
 */

const { createClient } = require("@supabase/supabase-js");
const { captureError } = require("./sentry");
const { json } = require("./http");

/** windowSec + max per key. Keys are "<u|ip>:<id>:<function>[:<action>]". */
const LIMITS = {
  default:        { windowSec: 60,   max: 60 },  // per user, per endpoint
  publicLink:     { windowSec: 60,   max: 20 },  // per IP: verify / unsubscribe pages
  addRecipient:   { windowSec: 3600, max: 10 },
  welcome:        { windowSec: 3600, max: 5 },
  billing:        { windowSec: 3600, max: 10 },
  deleteAccount:  { windowSec: 3600, max: 3 },
  scanTrigger:    { windowSec: 60,   max: 10 },
  supplierImport: { windowSec: 3600, max: 30 },  // previews + imports
};

let _client = null;
function client() {
  if (!_client) {
    _client = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false },
    });
  }
  return _client;
}

/** @returns {Promise<boolean>} true = allowed */
async function rateLimit(key, { windowSec, max }) {
  if (process.env.RATE_LIMIT_DISABLED === "1") return true;
  try {
    const { data, error } = await client().rpc("hit_rate_limit", {
      p_key: String(key).slice(0, 200),
      p_window_seconds: windowSec,
      p_max: max,
    });
    if (error) throw error;
    return data !== false;
  } catch (err) {
    captureError(err, { fn: "rate-limit", key });
    console.warn("[rate-limit] check failed, allowing request:", err?.message ?? err);
    return true;
  }
}

/** @returns {Promise<object|null>} a 429 response, or null when allowed */
async function enforceRateLimit(key, limit) {
  const allowed = await rateLimit(key, limit);
  if (allowed) return null;
  return json(
    429,
    { error: "Too many requests. Please wait a moment and try again." },
    { "Retry-After": String(limit.windowSec) },
  );
}

module.exports = { LIMITS, rateLimit, enforceRateLimit };
