#!/usr/bin/env node
/**
 * launch-check — verify production settings before partners arrive
 * (build plan S1 "launch checks" and Track 3 "this week"). Read-only.
 *
 *   netlify dev:exec --context production node supplypulse-frontend/scripts/launch-check.js
 *
 * Checks the environment the functions will see, and asks Resend whether the
 * sender's domain is verified. Items it can't see (Supabase plan, spend
 * limits at OpenAI/Tavily, the Tavily card, uptime monitor) are listed as
 * manual reminders at the end. Exits 1 if any check fails.
 */

const PRODUCTION_ORIGIN = "https://supplypulse.online";
const SENDER_DOMAIN = "supplypulse.online";
const MIN_EMAIL_BUDGET = 101; // Resend free plan is 100/day — partners need more

/**
 * Pure: checks an env object. Exported for tests.
 * @returns {Array<{ ok:boolean, name:string, detail:string }>}
 */
function checkEnv(env) {
  const results = [];
  const add = (ok, name, detail) => results.push({ ok, name, detail });

  const from = env.EMAIL_FROM ?? "";
  const fromDomain = (from.match(/@([^>\s]+)>?\s*$/)?.[1] ?? "").toLowerCase();
  add(fromDomain === SENDER_DOMAIN, "EMAIL_FROM uses the verified domain",
    from ? `${from}` : "unset → onboarding@resend.dev only reaches the Resend account owner");

  if (env.ALERT_FROM_EMAIL) {
    const alertDomain = (env.ALERT_FROM_EMAIL.match(/@([^>\s]+)>?\s*$/)?.[1] ?? "").toLowerCase();
    add(alertDomain === SENDER_DOMAIN, "ALERT_FROM_EMAIL uses the verified domain", env.ALERT_FROM_EMAIL);
  }

  const budget = Number.parseInt(env.EMAIL_DAILY_BUDGET ?? "", 10);
  add(Number.isFinite(budget) && budget >= MIN_EMAIL_BUDGET, "EMAIL_DAILY_BUDGET raised above the free 100/day",
    Number.isFinite(budget) ? String(budget) : "unset (defaults to 100)");

  add(Boolean(env.RESEND_API_KEY), "RESEND_API_KEY set", env.RESEND_API_KEY ? "set" : "missing");

  for (const key of ["APP_URL", "URL"]) {
    const v = (env[key] ?? "").replace(/\/$/, "");
    add(v === PRODUCTION_ORIGIN, `${key} is ${PRODUCTION_ORIGIN}`, v || "unset");
  }

  add(env.NEXT_PUBLIC_CHECKOUT_ENABLED !== "1", "Stripe checkout hidden (NEXT_PUBLIC_CHECKOUT_ENABLED not 1)",
    env.NEXT_PUBLIC_CHECKOUT_ENABLED ?? "unset");

  add(Boolean(env.TAVILY_API_KEY), "TAVILY_API_KEY set", env.TAVILY_API_KEY ? "set" : "missing");
  add(Boolean(env.SERPER_API_KEY), "SERPER_API_KEY set (search fallback)", env.SERPER_API_KEY ? "set" : "missing — no fallback when Tavily fails");
  add(Boolean(env.SENTRY_DSN), "SENTRY_DSN set", env.SENTRY_DSN ? "set" : "missing — errors go unreported");
  add((env.SCHEDULED_SECRET ?? "").length >= 32, "SCHEDULED_SECRET is long and random",
    env.SCHEDULED_SECRET ? `${env.SCHEDULED_SECRET.length} chars` : "missing");
  add((env.EMAIL_TOKEN_SECRET ?? "").length >= 32, "EMAIL_TOKEN_SECRET is long and random",
    env.EMAIL_TOKEN_SECRET ? `${env.EMAIL_TOKEN_SECRET.length} chars` : "missing");
  add(env.SCAN_LIGHT_MODE !== "0", "Light scan mode on (cost control)", env.SCAN_LIGHT_MODE ?? "unset (on)");

  add(true, "Partner contact on /partners and /pricing (informational)",
    [`email=${env.NEXT_PUBLIC_PARTNERS_EMAIL ?? "support@supplypulse.online (default)"}`,
      `WhatsApp=${env.NEXT_PUBLIC_PARTNERS_WHATSAPP ? "set" : "unset (button hidden)"}`].join(", "));
  add(true, "UN Security Council list (informational)",
    env.WATCHLIST_ENABLE_UN === "1"
      ? "enabled: confirm the UN's terms allow commercial reuse"
      : "off (WATCHLIST_ENABLE_UN not 1)");

  add(true, "AI provider / models in use (informational)",
    [`LLM_PROVIDER=${env.LLM_PROVIDER ?? "openai (default)"}`,
      `OPENAI_MODEL_SMART=${env.OPENAI_MODEL_SMART ?? "gpt-4o (default)"}`,
      `OPENAI_MODEL_FAST=${env.OPENAI_MODEL_FAST ?? "gpt-4o-mini (default)"}`,
      env.GEMINI_MODEL ? `GEMINI_MODEL=${env.GEMINI_MODEL}` : null].filter(Boolean).join(", "));

  return results;
}

async function checkResendDomain(env) {
  if (!env.RESEND_API_KEY) return { ok: false, name: "Resend domain verified", detail: "no API key" };
  try {
    const res = await fetch("https://api.resend.com/domains", {
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}` },
    });
    if (!res.ok) {
      // Sending-only keys can't list domains.
      return { ok: false, name: "Resend domain verified", detail: `HTTP ${res.status} — check by hand in the Resend dashboard` };
    }
    const body = await res.json();
    const domain = (body.data ?? []).find((d) => d.name === SENDER_DOMAIN);
    return {
      ok: domain?.status === "verified",
      name: `Resend domain ${SENDER_DOMAIN} verified (SPF/DKIM)`,
      detail: domain ? domain.status : "not added to Resend",
    };
  } catch (err) {
    return { ok: false, name: "Resend domain verified", detail: err.message };
  }
}

const MANUAL = [
  "Supabase project on the Pro plan (daily backups, no pausing)",
  "Supabase Auth: custom SMTP through Resend; Site URL and redirect allow-list = https://supplypulse.online",
  "DMARC record for supplypulse.online",
  "netlify.app address redirects to https://supplypulse.online",
  "Spend limits set at the AI provider and Tavily; card on Tavily (free 1,000 credits won't cover partners)",
  "Uptime monitor on https://supplypulse.online",
  "Netlify plan covers background and scheduled functions",
  "Migration 0012_partner_access applied BEFORE this deploy",
];

async function main() {
  const results = [...checkEnv(process.env), await checkResendDomain(process.env)];
  for (const r of results) console.log(`${r.ok ? "PASS" : "FAIL"}  ${r.name} — ${r.detail}`);
  console.log("\nCheck by hand:");
  for (const m of MANUAL) console.log(`  [ ] ${m}`);
  const failed = results.filter((r) => !r.ok).length;
  console.log(failed ? `\n${failed} check(s) failed.` : "\nAll automatic checks passed.");
  process.exit(failed ? 1 : 0);
}

if (require.main === module) main();

module.exports = { checkEnv };
