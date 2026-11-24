/**
 * Only allow same-site relative paths as post-auth redirect targets.
 * Blocks open redirects like `//evil.com`, `/\evil.com` and absolute URLs.
 */
export function safeNextPath(
  raw: string | null | undefined,
  fallback = "/dashboard",
): string {
  if (!raw) return fallback;
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\")) {
    return fallback;
  }
  return raw;
}