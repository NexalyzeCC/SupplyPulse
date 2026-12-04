/**
 * UI mirror of netlify/functions/lib/risk-categories.js — the one list of
 * risk categories (supplier_signals.type). tests/risk-categories.test.ts
 * fails if the two drift, or if the database constraint (migration 0013)
 * doesn't match. Change the functions file first, then this one.
 */

export const RISK_CATEGORIES = [
  { key: "forced_labour",   label: "Forced labour" },
  { key: "child_labour",    label: "Child labour" },
  { key: "wages_hours",     label: "Wages and hours" },
  { key: "health_safety",   label: "Health and safety" },
  { key: "environment",     label: "Environment" },
  { key: "sanctions_trade", label: "Sanctions and trade" },
  { key: "financial",       label: "Financial distress" },
  { key: "operational",     label: "Operational disruption" },
  { key: "legal",           label: "Legal" },
  { key: "leadership",      label: "Leadership" },
  { key: "news",            label: "Other news" },
] as const;

export type RiskCategory = (typeof RISK_CATEGORIES)[number]["key"];

export const RISK_CATEGORY_KEYS: RiskCategory[] = RISK_CATEGORIES.map((c) => c.key);

const LABELS = new Map<string, string>(RISK_CATEGORIES.map((c) => [c.key, c.label]));

export function categoryLabel(key: string): string {
  return LABELS.get(key) ?? key;
}
