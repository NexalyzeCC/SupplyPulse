#!/usr/bin/env node
/**
 * Fails (exit 1) if anything that looks like a server-side secret ended up in
 * the JavaScript/CSS shipped to browsers (.next/static). Run after `next build`.
 *
 *   node scripts/check-bundle-secrets.js
 *
 * A NEXT_PUBLIC_* variable is inlined into the bundle, so putting a secret in
 * one would leak it to every visitor. This catches that before deploy.
 */

const fs = require("fs");
const path = require("path");

const STATIC_DIR = path.join(__dirname, "..", ".next", "static");

const PATTERNS = [
  { name: "Stripe secret key", re: /\b(sk|rk)_(live|test)_[A-Za-z0-9]{10,}/ },
  { name: "Stripe webhook secret", re: /\bwhsec_[A-Za-z0-9]{10,}/ },
  { name: "Resend API key", re: /\bre_[A-Za-z0-9]{8,}_[A-Za-z0-9]{8,}/ },
  { name: "OpenAI API key", re: /\bsk-(proj-)?[A-Za-z0-9_-]{20,}/ },
  { name: "Google API key", re: /\bAIza[0-9A-Za-z_-]{35}\b/ },
  { name: "Supabase secret key", re: /\bsb_secret_[A-Za-z0-9_-]{10,}/ },
  { name: "Supabase service-role JWT", re: /"role"\s*:\s*"service_role"/ },
  { name: "Service-role env name", re: /SUPABASE_SERVICE_ROLE_KEY/ },
  { name: "Private key block", re: /-----BEGIN (RSA |EC )?PRIVATE KEY-----/ },
];

// JWTs in the bundle (e.g. the anon key) are fine unless their payload says
// service_role, so decode them and check.
const JWT_RE = /eyJ[A-Za-z0-9_-]{10,}\.(eyJ[A-Za-z0-9_-]{10,})\.[A-Za-z0-9_-]{10,}/g;

function* walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(full);
    else if (/\.(js|css|json|html|txt|map)$/.test(entry.name)) yield full;
  }
}

if (!fs.existsSync(STATIC_DIR)) {
  console.error(`[check-bundle-secrets] ${STATIC_DIR} not found. Run \`npm run build\` first.`);
  process.exit(1);
}

const findings = [];
let files = 0;

for (const file of walk(STATIC_DIR)) {
  files++;
  const text = fs.readFileSync(file, "utf8");
  for (const { name, re } of PATTERNS) {
    if (re.test(text)) findings.push(`${name} in ${path.relative(process.cwd(), file)}`);
  }
  for (const match of text.matchAll(JWT_RE)) {
    try {
      const payload = JSON.parse(Buffer.from(match[1], "base64url").toString("utf8"));
      if (payload.role === "service_role") {
        findings.push(`service_role JWT in ${path.relative(process.cwd(), file)}`);
      }
    } catch {
      /* not a JWT */
    }
  }
}

if (findings.length) {
  console.error("[check-bundle-secrets] Possible secrets in the browser bundle:");
  for (const f of findings) console.error(`  - ${f}`);
  process.exit(1);
}

console.log(`[check-bundle-secrets] OK — scanned ${files} files, no secrets found.`);
