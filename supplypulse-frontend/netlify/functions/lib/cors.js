/**
 * Response headers shared by every JSON endpoint.
 *
 * CORS: only APP_URL's origin may call the API from a browser. When APP_URL is
 * unset no Access-Control-Allow-Origin header is sent at all — same-origin
 * requests (the normal case: /api/* on the app's own domain) still work, and
 * other sites are refused. Never "*".
 */

function allowedOrigin() {
  const raw = process.env.APP_URL;
  if (!raw) return null;
  try {
    return new URL(raw).origin;
  } catch {
    return null;
  }
}

function buildHeaders() {
  const headers = {
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
    "Vary": "Origin",
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "no-store",
  };
  const origin = allowedOrigin();
  if (origin) headers["Access-Control-Allow-Origin"] = origin;
  return headers;
}

const HEADERS = buildHeaders();

function preflight(event) {
  if (event.httpMethod === "OPTIONS") return { statusCode: 204, headers: HEADERS };
  return null;
}

module.exports = { HEADERS, preflight, buildHeaders };
