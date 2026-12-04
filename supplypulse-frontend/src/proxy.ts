import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseAnonKey, getSupabaseUrl } from "@/lib/supabase/env";
import { buildCsp, createNonce, CSP_RESPONSE_HEADER } from "@/lib/csp";

// The single auth gate (Next 16 renamed middleware.ts → proxy.ts).

// Routes that require authentication
const PROTECTED_PREFIXES = ["/dashboard", "/suppliers", "/alerts", "/profile", "/screening", "/reports"];

// Routes that are always public
const PUBLIC_ROUTES = new Set([
  "/",
  "/login",
  "/signup",
  "/callback",
  "/confirm",
  "/forgot-password",
  "/reset-password",
  // Legal pages: public, and no Supabase session lookup needed.
  "/terms",
  "/privacy",
  "/methodology",
  "/contact",
  // Public marketing pages (same layout group).
  "/partners",
  "/pricing",
]);

function isProtected(pathname: string): boolean {
  return PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(prefix + "/"),
  );
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Per-request nonce. Next.js reads it from the request's CSP header and
  // stamps it on its own scripts during rendering.
  const nonce = createNonce();
  const csp = buildCsp(nonce);

  /** Pass the request on with the nonce headers (re-read so rotated cookies are included). */
  function forward() {
    const headers = new Headers(request.headers);
    headers.set("x-nonce", nonce);
    headers.set("Content-Security-Policy", csp);
    return NextResponse.next({ request: { headers } });
  }

  function withCsp<T extends NextResponse>(res: T): T {
    res.headers.set(CSP_RESPONSE_HEADER, csp);
    return res;
  }

  // Pass through all public routes immediately — no session work needed
  if (PUBLIC_ROUTES.has(pathname)) {
    return withCsp(forward());
  }

  // Build a mutable response so the Supabase client can set/rotate cookies
  let response = forward();

  const supabase = createServerClient(getSupabaseUrl(), getSupabaseAnonKey(), {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        // Write cookies onto the request so server components see them…
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value),
        );
        // …and onto the response so the browser persists the rotation
        response = forward();
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options),
        );
      },
    },
  });

  // IMPORTANT: Do not add any logic between createServerClient and
  // getUser(). A subtle bug can make it hard to debug issues with
  // users being randomly logged out.
  //
  // getUser() validates the JWT with Supabase's servers on every call
  // and triggers a silent token rotation when the access token is close
  // to expiry.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Guard protected routes — redirect to /login when unauthenticated
  if (isProtected(pathname) && !user) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    // Preserve the intended destination so we can redirect back after login
    loginUrl.searchParams.set("redirectTo", pathname);
    return withCsp(NextResponse.redirect(loginUrl));
  }

  // Return the (potentially cookie-updated) response
  return withCsp(response);
}

export const config = {
  matcher: [
    /*
     * Match all request paths EXCEPT:
     *   - _next/static  (static files)
     *   - _next/image   (image optimisation)
     *   - favicon.ico, sitemap.xml, robots.txt
     *   - any file with an extension (images, fonts, etc.)
     */
    "/((?!_next/static|_next/image|favicon.ico|sitemap.xml|robots.txt|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|woff2?)$).*)",
  ],
};
