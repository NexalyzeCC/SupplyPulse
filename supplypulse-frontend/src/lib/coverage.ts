/**
 * Coverage label: how much public information the last 90 days produced for
 * a supplier (counts from the supplier_coverage() RPC, migration 0014).
 * It answers "the scores feel random": a score built on few sources is
 * labelled as such. Low coverage means few public sources, NOT low risk.
 */

export type CoverageLevel = "good" | "limited" | "low";

export interface Coverage {
  level:   CoverageLevel;
  signals: number;
  sources: number;
}

export const COVERAGE_WINDOW_DAYS = 90;

export const COVERAGE_LABELS: Record<CoverageLevel, string> = {
  good:    "Good coverage",
  limited: "Limited coverage",
  low:     "Low coverage (few public sources)",
};

export const COVERAGE_EXPLAINER =
  "Coverage counts the signals and distinct news sites found for this supplier in the last 90 days. " +
  "Low coverage means few public sources, not low risk.";

/** Good: ≥ 3 distinct sites and ≥ 3 signals. Limited: at least one signal. Low: none. */
export function coverageLevel(signals: number, sources: number): CoverageLevel {
  if (sources >= 3 && signals >= 3) return "good";
  if (signals >= 1) return "limited";
  return "low";
}

export function toCoverage(row: { signals: number; sources: number } | undefined): Coverage {
  const signals = row?.signals ?? 0;
  const sources = row?.sources ?? 0;
  return { level: coverageLevel(signals, sources), signals, sources };
}
