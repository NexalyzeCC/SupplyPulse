/**
 * Server-side trigger for the welcome email, called from the auth routes
 * right after a signup confirmation succeeds. The send-welcome function is
 * idempotent (one welcome per user), so calling it more than once is safe.
 *
 * Awaited with a short timeout: a fire-and-forget fetch can be cut off when
 * the serverless route returns, and a slow email must never delay login much.
 */

const TIMEOUT_MS = 3000;

/** Absolute URL of a Netlify function, usable from server code. */
function functionUrl(name: string, requestOrigin: string): string {
  const apiBase = process.env.NEXT_PUBLIC_API_URL?.trim().replace(/\/+$/, "");
  if (apiBase) return `${apiBase}/api/${name}`;
  // Netlify sets URL (also under `netlify dev`); fall back to the request origin.
  const base = (process.env.URL || requestOrigin).replace(/\/+$/, "");
  return `${base}/.netlify/functions/${name}`;
}

export async function triggerWelcomeEmail(
  accessToken: string | undefined,
  requestOrigin: string,
): Promise<void> {
  if (!accessToken) return;
  try {
    await fetch(functionUrl("send-welcome", requestOrigin), {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
  } catch (err) {
    // Never block sign-in on the welcome email.
    console.warn("[welcome] trigger failed:", err instanceof Error ? err.message : err);
  }
}
