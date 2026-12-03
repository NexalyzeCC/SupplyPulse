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
      "Email alerts",
      "Score history",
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
      "Email + Slack alerts",
      "Score trajectory + signals feed",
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

/** Human-readable string for a supplier limit (handles Infinity). */
export function formatLimit(limit: number): string {
  return Number.isFinite(limit) ? String(limit) : "Unlimited";
}
