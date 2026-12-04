#!/usr/bin/env node
/**
 * grant-plan — give an account a plan until a date, outside Stripe.
 *
 *   node scripts/grant-plan.js <email> <tier> <YYYY-MM-DD> [--invoice]
 *   node scripts/grant-plan.js <email> --revoke
 *   node scripts/grant-plan.js <email> --show
 *
 * tier: teams | business (or pro | enterprise). The date is the last day of
 * access, inclusive (UTC). Default kind is "partner" (free design-partner
 * access); --invoice records a manually invoiced customer before Paddle.
 *
 * Run from the repo root with production env loaded:
 *   netlify dev:exec --context production node supplypulse-frontend/scripts/grant-plan.js jane@acme.lk teams 2027-04-15
 *
 * Writes only the grant_* columns of user_subscriptions (migration 0012),
 * which the Stripe webhook never touches. The effective plan is the higher of
 * the grant and any active Stripe plan (netlify/functions/lib/plan.js).
 */

const { serviceClient, findUserByEmail } = require("./lib/admin");
const { resolvePlan, utcDate, PLAN_COLUMNS } = require("../netlify/functions/lib/plan");

const TIER_ALIASES = {
  teams: "pro",
  pro: "pro",
  business: "enterprise",
  enterprise: "enterprise",
};
const TIER_NAMES = { starter: "Free", pro: "Teams", enterprise: "Business" };

const USAGE =
  "Usage: grant-plan.js <email> <teams|business> <YYYY-MM-DD> [--invoice]\n" +
  "       grant-plan.js <email> --revoke\n" +
  "       grant-plan.js <email> --show";

function isValidDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/**
 * Pure argument parsing, exported for tests.
 * @returns {{ ok:true, action:"grant"|"revoke"|"show", email:string,
 *             tier?:string, until?:string, kind?:string } | { ok:false, error:string }}
 */
function parseArgs(argv, now = new Date()) {
  const flags = new Set(argv.filter((a) => a.startsWith("--")));
  const args = argv.filter((a) => !a.startsWith("--"));
  const unknown = [...flags].filter((f) => !["--invoice", "--revoke", "--show"].includes(f));
  if (unknown.length) return { ok: false, error: `Unknown option ${unknown[0]}\n${USAGE}` };

  const email = args[0];
  if (!email || !email.includes("@")) return { ok: false, error: USAGE };

  if (flags.has("--revoke") || flags.has("--show")) {
    if (args.length !== 1) return { ok: false, error: USAGE };
    return { ok: true, action: flags.has("--revoke") ? "revoke" : "show", email };
  }

  if (args.length !== 3) return { ok: false, error: USAGE };
  const tier = TIER_ALIASES[args[1].toLowerCase()];
  if (!tier) return { ok: false, error: `Unknown tier "${args[1]}" — use teams or business.` };

  const until = args[2];
  if (!isValidDate(until)) return { ok: false, error: `"${until}" is not a date (YYYY-MM-DD).` };
  if (until < utcDate(now)) return { ok: false, error: `${until} is in the past.` };

  return { ok: true, action: "grant", email, tier, until, kind: flags.has("--invoice") ? "invoice" : "partner" };
}

function describe(row) {
  const plan = resolvePlan(row);
  const lines = [`  Effective plan: ${TIER_NAMES[plan.tier]} (${plan.source})`];
  lines.push(`  Stripe plan:    ${TIER_NAMES[row?.tier] ?? row?.tier ?? "none"} (${row?.status ?? "no row"})`);
  if (row?.grant_tier) {
    const running = plan.grant ? "running" : "expired";
    lines.push(`  Grant:          ${row.grant_kind} ${TIER_NAMES[row.grant_tier]} until ${row.grant_until} (${running})`);
  } else {
    lines.push("  Grant:          none");
  }
  return lines.join("\n");
}

async function main() {
  const parsed = parseArgs(process.argv.slice(2));
  if (!parsed.ok) {
    console.error(parsed.error);
    process.exit(1);
  }

  const supabase = serviceClient();
  const user = await findUserByEmail(supabase, parsed.email);
  if (!user) {
    console.error(`No account with email ${parsed.email}. They must sign up first.`);
    process.exit(1);
  }

  const read = async () => {
    const { data, error } = await supabase
      .from("user_subscriptions")
      .select(PLAN_COLUMNS)
      .eq("user_id", user.id)
      .maybeSingle();
    if (error) throw error;
    return data;
  };

  if (parsed.action !== "show") {
    const fields = parsed.action === "grant"
      ? { grant_tier: parsed.tier, grant_until: parsed.until, grant_kind: parsed.kind, granted_at: new Date().toISOString() }
      : { grant_tier: null, grant_until: null, grant_kind: null, granted_at: null };
    // Upsert so an account missing its row (see migration 0011) still gets
    // one; tier/status keep their column defaults (starter/active) on insert.
    const { error } = await supabase
      .from("user_subscriptions")
      .upsert({ user_id: user.id, ...fields }, { onConflict: "user_id" });
    if (error) throw error;
    console.log(parsed.action === "grant" ? `Granted ${parsed.email}:` : `Revoked grant for ${parsed.email}:`);
  } else {
    console.log(`${parsed.email}:`);
  }

  console.log(describe(await read()));
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err.message ?? err);
    process.exit(1);
  });
}

module.exports = { parseArgs, isValidDate, TIER_ALIASES };
