/**
 * The one answer to "which plan is this user on?" for the functions.
 * Mirrored for the UI by resolvePlan() in src/lib/plans.ts — tests/plan.test.ts
 * runs both over the same cases, so change them together.
 *
 * A user_subscriptions row carries two independent sources:
 *   • the Stripe plan (tier + status), written only by stripe-webhook.js;
 *   • a grant (grant_tier + grant_until + grant_kind), written only by
 *     scripts/grant-plan.js — partner access or a manually invoiced customer.
 * The effective tier is the higher of the Stripe tier (only while status is
 * "active") and the grant (while grant_until, a date, is today or later, UTC).
 * No row, or nothing active, means Free ("starter").
 */

/** Columns every caller must select for resolvePlan(). */
const PLAN_COLUMNS = "tier, status, grant_tier, grant_until, grant_kind";

const TIER_RANK = { starter: 0, pro: 1, enterprise: 2 };

function knownTier(value) {
  return Object.hasOwn(TIER_RANK, value) ? value : "starter";
}

/** "YYYY-MM-DD" for the UTC day of `now`. */
function utcDate(now = new Date()) {
  return now.toISOString().slice(0, 10);
}

/**
 * The grant on a row if it is still running, else null.
 * @returns {{ tier:"pro"|"enterprise", kind:"partner"|"invoice", until:string } | null}
 */
function activeGrant(sub, now = new Date()) {
  if (!sub?.grant_tier || !sub.grant_until) return null;
  const tier = knownTier(sub.grant_tier);
  if (tier === "starter") return null;
  const until = String(sub.grant_until).slice(0, 10);
  if (until < utcDate(now)) return null;
  return { tier, kind: sub.grant_kind === "invoice" ? "invoice" : "partner", until };
}

/**
 * @param {{ tier?:string, status?:string, grant_tier?:string|null,
 *           grant_until?:string|null, grant_kind?:string|null }|null|undefined} sub
 * @param {Date} [now]
 * @returns {{ tier:"starter"|"pro"|"enterprise",
 *             source:"grant"|"subscription"|"none",
 *             grant: ReturnType<typeof activeGrant> }}
 *   source "none" = a row whose Stripe plan isn't active and has no running
 *   grant (or no row at all): Free, and scheduled-scan skips it.
 */
function resolvePlan(sub, now = new Date()) {
  const grant = activeGrant(sub, now);
  const paid = sub?.status === "active" ? knownTier(sub.tier) : null;

  if (grant && (paid === null || TIER_RANK[grant.tier] > TIER_RANK[paid])) {
    return { tier: grant.tier, source: "grant", grant };
  }
  if (paid !== null) return { tier: paid, source: "subscription", grant };
  return { tier: "starter", source: "none", grant: null };
}

/** Effective tier only. */
function effectiveTier(sub, now = new Date()) {
  return resolvePlan(sub, now).tier;
}

/** Loads one user's row and resolves it. Throws on a database error. */
async function loadPlan(supabase, userId, now = new Date()) {
  const { data, error } = await supabase
    .from("user_subscriptions")
    .select(PLAN_COLUMNS)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  return resolvePlan(data, now);
}

module.exports = {
  PLAN_COLUMNS,
  TIER_RANK,
  utcDate,
  activeGrant,
  resolvePlan,
  effectiveTier,
  loadPlan,
};
