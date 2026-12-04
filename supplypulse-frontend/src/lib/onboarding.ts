/**
 * Onboarding checklist steps, shown on the dashboard until all are done or
 * the user dismisses it. The day-3 reminder email uses the same keys
 * (netlify/functions/lib/onboarding.js; tests/onboarding.test.ts keeps them
 * in sync).
 */

export interface OnboardingState {
  supplierCount:   number;
  scoredCount:     number;
  verifiedEmail:   boolean;
  digestChosen:    boolean;
}

export interface OnboardingStep {
  key:   "suppliers" | "scores" | "alert_email" | "digest";
  label: string;
  hint:  string;
  href:  string;
  done:  boolean;
}

export function onboardingSteps(s: OnboardingState): OnboardingStep[] {
  return [
    { key: "suppliers", label: "Add or import your suppliers",
      hint: "Import a CSV of up to 200, or add them one by one.", href: "/suppliers/import", done: s.supplierCount > 0 },
    { key: "scores", label: "See your first scores",
      hint: "Each supplier gets a 0–100 score with the signals behind it.", href: "/dashboard", done: s.scoredCount > 0 },
    { key: "alert_email", label: "Confirm your alert email",
      hint: "Alerts only go to confirmed addresses.", href: "/alerts", done: s.verifiedEmail },
    { key: "digest", label: "Choose your digest frequency",
      hint: "A daily or weekly summary of what changed.", href: "/profile", done: s.digestChosen },
  ];
}
