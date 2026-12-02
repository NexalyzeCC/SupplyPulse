import type { NextConfig } from "next";
import path from "node:path";

// Applied to every page. The Content-Security-Policy is per-request (it
// carries a nonce), so it's set in proxy.ts instead — see src/lib/csp.ts.
const SECURITY_HEADERS = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()",
  },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
];

const nextConfig: NextConfig = {
  turbopack: {
    root: path.join(__dirname),
  },

  // Don't advertise the framework in every response.
  poweredByHeader: false,

  // The app never uses next/image. Turning the optimizer off removes the
  // /_next/image endpoint, which has been the entry point for several
  // Next.js security advisories.
  images: { unoptimized: true },

  async headers() {
    return [{ source: "/:path*", headers: SECURITY_HEADERS }];
  },
};

export default nextConfig;
