/**
 * Single source of truth for subscription tier metadata.
 * Kept in sync with TIER_LIMITS / MANUAL_SCAN_LIMITS in
 * netlify/functions/suppliers.js and the price → tier map in
 * netlify/functions/stripe-tiers.js (tests/plans-sync.test.js checks limits).
 *
 * Scan cadence (netlify/functions/lib/agent/scan-mode.js): paid plans get a
 * daily light news check plus a weekly full re-score; Free gets a weekly
 * full re-score on Mondays.
 */

export type Tier = "starter" | "pro" | "enterprise";

export interface PlanMeta {
  id:           Tier;
  name:         string;
  /**
   * Display price for the marketing UI. The actual amount charged is set in
   * Stripe — this is purely cosmetic. Keep in sync with the Stripe Price you
   * point at via `STRIPE_PRICE_PRO` / `STRIPE_PRICE_ENTERPRISE`.
   */
  priceUsd:     number;
  /** Maximum suppliers a user on this plan can watchlist. */
  supplierLimit: number;
  /** Human-readable scan cadence. */
  scanFrequency: string;
  /** Tagline shown under the plan name. */
  tagline:      string;
  /** Feature bullets shown on the plan card. */
  features:     string[];
}

export const PLANS: Record<Tier, PlanMeta> = {
  starter: {
    id:            "starter",
    name:          "Free",
    priceUsd:      0,
    supplierLimit: 3,
    scanFrequency: "Weekly re-score (Mondays)",
    tagline:       "For exploring the product.",
    features: [
      "Up to 3 suppliers",
      "Weekly full re-score (Mondays)",
      "Sanctions & forced-labour watchlist screening",
      "Email alerts",
      "Monthly due-diligence report",
    ],
  },
  pro: {
    id:            "pro",
    name:          "Teams",
    priceUsd:      49,
    supplierLimit: 25,
    scanFrequency: "Daily news check + weekly re-score",
    tagline:       "For active risk teams.",
    features: [
      "Up to 25 suppliers",
      "Daily news check, weekly full re-score",
      "Instant re-score when material news appears",
      "Sanctions & forced-labour watchlist screening",
      "CSV import with instant first scans",
      "Email + Slack alerts",
      "Action log + monthly due-diligence report",
      "On-demand scans (up to 25/day)",
    ],
  },
  enterprise: {
    id:            "enterprise",
    name:          "Business",
    priceUsd:      249,
    supplierLimit: 150,
    scanFrequency: "Daily news check + weekly re-score",
    tagline:       "For scaling procurement orgs.",
    features: [
      "Up to 150 suppliers (contact us for more)",
      "Daily news check, weekly full re-score",
      "Instant re-score when material news appears",
      "Sanctions & forced-labour watchlist screening",
      "CSV import with instant first scans",
      "Action log + monthly due-diligence report",
      "On-demand scans (up to 150/day)",
      "Email + Slack alerts",
      "Priority support",
    ],
  },
};

/**
 * Format a USD plan price for display (e.g. 19.99 → "19.99", 49 → "49").
 * Strips trailing ".00" for cleaner whole-dollar amounts.
 */
export function formatPrice(amount: number): string {
  const fixed = amount.toFixed(2);
  return fixed.endsWith(".00") ? fixed.slice(0, -3) : fixed;
}

export const TIER_ORDER: Tier[] = ["starter", "pro", "enterprise"];

/** Coerce an unknown string into a known Tier, falling back to starter. */
export function normalizeTier(value: string | null | undefined): Tier {
  if (value === "pro" || value === "enterprise" || value === "starter") {
    return value;
  }
  return "starter";
}

// ─── Effective plan ──────────────────────────────────────────────────────────
// Mirror of netlify/functions/lib/plan.js (tests/plan.test.ts checks both
// against the same cases). A row has a Stripe plan (tier + status) and an
// optional time-limited grant (partner access or a manually invoiced
// customer); the effective tier is the higher of the two that are running.

/** Columns to select from user_subscriptions for resolvePlan(). */
export const PLAN_COLUMNS = "tier, status, grant_tier, grant_until, grant_kind";

export interface PlanRow {
  tier?:        string | null;
  status?:      string | null;
  grant_tier?:  string | null;
  grant_until?: string | null;
  grant_kind?:  string | null;
}

export interface PlanGrant {
  tier:  Exclude<Tier, "starter">;
  kind:  "partner" | "invoice";
  /** Last day of access, "YYYY-MM-DD" (inclusive, UTC). */
  until: string;
}

export interface ResolvedPlan {
  tier:   Tier;
  /** "none" = lapsed Stripe plan and no running grant (or no row): Free. */
  source: "grant" | "subscription" | "none";
  grant:  PlanGrant | null;
}

function utcDate(now: Date): string {
  return now.toISOString().slice(0, 10);
}

export function activeGrant(row: PlanRow | null | undefined, now = new Date()): PlanGrant | null {
  if (!row?.grant_tier || !row.grant_until) return null;
  const tier = normalizeTier(row.grant_tier);
  if (tier === "starter") return null;
  const until = String(row.grant_until).slice(0, 10);
  if (until < utcDate(now)) return null;
  return { tier, kind: row.grant_kind === "invoice" ? "invoice" : "partner", until };
}

export function resolvePlan(row: PlanRow | null | undefined, now = new Date()): ResolvedPlan {
  const grant = activeGrant(row, now);
  const paid = row?.status === "active" ? normalizeTier(row.tier) : null;
  const rank = (t: Tier) => TIER_ORDER.indexOf(t);

  if (grant && (paid === null || rank(grant.tier) > rank(paid))) {
    return { tier: grant.tier, source: "grant", grant };
  }
  if (paid !== null) return { tier: paid, source: "subscription", grant };
  return { tier: "starter", source: "none", grant: null };
}

/** "Partner access: Teams until 15 April 2027" (date shown as stored, UTC). */
export function grantLabel(grant: PlanGrant): string {
  const [y, m, d] = grant.until.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-GB", {
    day: "numeric", month: "long", year: "numeric", timeZone: "UTC",
  });
  const prefix = grant.kind === "invoice" ? "Invoiced plan" : "Partner access";
  return `${prefix}: ${PLANS[grant.tier].name} until ${date}`;
}

/**
 * Stripe checkout is switched off until payments move to Paddle (build plan,
 * S7). Set NEXT_PUBLIC_CHECKOUT_ENABLED=1 to show the upgrade buttons again;
 * create-checkout.js checks the same variable.
 */
export function checkoutEnabled(): boolean {
  return process.env.NEXT_PUBLIC_CHECKOUT_ENABLED === "1";
}

/** Human-readable string for a supplier limit (handles Infinity). */
export function formatLimit(limit: number): string {
  return Number.isFinite(limit) ? String(limit) : "Unlimited";
}
