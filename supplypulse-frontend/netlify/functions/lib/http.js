/**
 * Small HTTP helpers shared by the function handlers:
 *   json()          — JSON response with the standard headers
 *   parseJsonBody() — size-capped JSON parsing + optional zod validation
 *   isUuid()        — id format check for query params
 *   serverError()   — report the real error, return a generic 500
 *   clientIp()      — caller IP for per-IP rate limits
 */

const { HEADERS } = require("./cors");
const { captureError } = require("./sentry");

const MAX_BODY_BYTES = 16 * 1024;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function json(statusCode, body, extraHeaders = {}) {
  return {
    statusCode,
    headers: { ...HEADERS, "Content-Type": "application/json", ...extraHeaders },
    body: JSON.stringify(body),
  };
}

function methodNotAllowed() {
  return json(405, { error: "Method not allowed" });
}

function firstIssue(error) {
  const issue = error?.issues?.[0];
  if (!issue) return "Invalid request body";
  const path = issue.path?.length ? `${issue.path.join(".")}: ` : "";
  return `${path}${issue.message}`;
}

/**
 * @param {{ body?: string|null, isBase64Encoded?: boolean }} event
 * @param {import("zod").ZodTypeAny} [schema]
 * @returns {{ data: any, response?: undefined } | { data?: undefined, response: object }}
 */
function parseJsonBody(event, schema, { maxBytes = MAX_BODY_BYTES } = {}) {
  const raw = event?.body ?? "";
  const text = event?.isBase64Encoded ? Buffer.from(raw, "base64").toString("utf8") : raw;

  if (Buffer.byteLength(text, "utf8") > maxBytes) {
    return { response: json(413, { error: "Request body too large" }) };
  }

  let parsed;
  try {
    parsed = text ? JSON.parse(text) : {};
  } catch {
    return { response: json(400, { error: "Invalid JSON body" }) };
  }

  if (!schema) return { data: parsed };

  const result = schema.safeParse(parsed);
  if (!result.success) {
    return { response: json(400, { error: firstIssue(result.error) }) };
  }
  return { data: result.data };
}

function isUuid(value) {
  return typeof value === "string" && UUID_RE.test(value);
}

/**
 * Log + report the real error, but never send its text to the browser:
 * database and library messages leak table names, columns and internals.
 */
function serverError(err, context = {}) {
  captureError(err, context);
  console.error(`[${context.fn ?? "function"}] error:`, err);
  return json(500, { error: "Something went wrong. Please try again." });
}

function clientIp(event) {
  const h = event?.headers ?? {};
  const direct = h["x-nf-client-connection-ip"] ?? h["X-Nf-Client-Connection-Ip"];
  if (direct) return String(direct);
  const fwd = h["x-forwarded-for"] ?? h["X-Forwarded-For"];
  if (fwd) return String(fwd).split(",")[0].trim();
  return "unknown";
}

module.exports = {
  MAX_BODY_BYTES,
  UUID_RE,
  json,
  methodNotAllowed,
  parseJsonBody,
  isUuid,
  serverError,
  clientIp,
};
