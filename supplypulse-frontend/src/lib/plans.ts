/**
 * Single source of truth for subscription tier metadata.
 * Kept in sync with TIER_LIMITS in netlify/functions/suppliers.js and
 * the price → tier map in netlify/functions/lib/stripe-tiers.js.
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
    scanFrequency: "Weekly (Mondays)",
    tagline:       "For exploring the product.",
    features: [
      "Up to 3 suppliers",
      "Weekly automated scans",
      "Email alerts",
      "Score history",
    ],
  },
  pro: {
    id:            "pro",
    name:          "Teams",
    priceUsd:      49,
    supplierLimit: 25,
    scanFrequency: "Daily",
    tagline:       "For active risk teams.",
    features: [
      "Up to 25 suppliers",
      "Daily automated scans",
      "Email + Slack alerts",
      "Score trajectory + signals feed",
      "On-demand scans (up to 50/day)",
    ],
  },
  enterprise: {
    id:            "enterprise",
    name:          "Business",
    priceUsd:      249,
    supplierLimit: Number.POSITIVE_INFINITY,
    scanFrequency: "Daily + on-demand",
    tagline:       "For scaling procurement orgs.",
    features: [
      "Unlimited suppliers",
      "Daily automated scans",
      "On-demand scans (fair use, 500/day)",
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
