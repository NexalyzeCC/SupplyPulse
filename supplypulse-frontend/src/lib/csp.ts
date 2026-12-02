/**
 * Content Security Policy for every page, built per request in proxy.ts.
 *
 * Scripts: only our own bundles carrying this request's nonce, plus scripts
 * those bundles load ('strict-dynamic' — e.g. Cloudflare Turnstile). Injected
 * <script> tags or inline handlers from an XSS bug won't run.
 *
 * Styles: 'unsafe-inline' is needed for React style={{…}} attributes,
 * Recharts and sonner. Inline styles can't execute code.
 *
 * Rollout: set NEXT_PUBLIC_CSP_REPORT_ONLY=true (build-time) to send the
 * policy as Content-Security-Policy-Report-Only, check the browser console on
 * every page, then remove the variable to enforce it.
 */

const TURNSTILE_ORIGIN = "https://challenges.cloudflare.com";

function origin(url: string | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

export function createNonce(): string {
  return Buffer.from(crypto.randomUUID()).toString("base64");
}

export function buildCsp(nonce: string): string {
  const isDev = process.env.NODE_ENV === "development";

  const supabase = origin(
    process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.NEXT_APP_SUPABASE_URL,
  );
  const supabaseWs = supabase ? supabase.replace(/^http/, "ws") : null;
  const api = origin(process.env.NEXT_PUBLIC_API_URL);

  const connect = ["'self'", supabase, supabaseWs, api, TURNSTILE_ORIGIN]
    .filter(Boolean)
    .join(" ");

  const directives = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' ${TURNSTILE_ORIGIN}${isDev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    `connect-src ${connect}`,
    `frame-src ${TURNSTILE_ORIGIN}`,
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ];
  if (!isDev) directives.push("upgrade-insecure-requests");

  return directives.join("; ");
}

export const CSP_RESPONSE_HEADER =
  process.env.NEXT_PUBLIC_CSP_REPORT_ONLY === "true"
    ? "Content-Security-Policy-Report-Only"
    : "Content-Security-Policy";
