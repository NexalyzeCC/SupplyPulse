/**
 * Onboarding steps for the day-3 reminder email (build plan S6). Mirrors
 * src/lib/onboarding.ts, which drives the dashboard checklist;
 * tests/onboarding.test.ts keeps the two in sync.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
// A user gets the reminder once, on the first run when their account is
// 3–5 days old (the window covers a missed daily run; email_log dedupes).
const REMINDER_MIN_AGE_DAYS = 3;
const REMINDER_MAX_AGE_DAYS = 5;

/**
 * @param {{ supplierCount: number, scoredCount: number, verifiedEmail: boolean, digestChosen: boolean }} s
 */
function onboardingSteps(s) {
  return [
    { key: "suppliers", label: "Add or import your suppliers", href: "/suppliers/import", done: s.supplierCount > 0 },
    { key: "scores", label: "See your first scores", href: "/dashboard", done: s.scoredCount > 0 },
    { key: "alert_email", label: "Confirm your alert email", href: "/alerts", done: s.verifiedEmail },
    { key: "digest", label: "Choose your digest frequency", href: "/profile", done: s.digestChosen },
  ];
}

/** Whether an account created at `createdAt` is due a reminder at `now`. */
function inReminderWindow(createdAt, now = new Date()) {
  const age = now.getTime() - new Date(createdAt).getTime();
  return age >= REMINDER_MIN_AGE_DAYS * DAY_MS && age < REMINDER_MAX_AGE_DAYS * DAY_MS;
}

/**
 * The reminder goes out only when setup is unfinished. "See your first
 * scores" alone doesn't count: it follows from adding suppliers and the
 * first scan, which the user can't hurry.
 */
function needsReminder(steps) {
  return steps.some((st) => !st.done && st.key !== "scores");
}

module.exports = {
  onboardingSteps,
  inReminderWindow,
  needsReminder,
  REMINDER_MIN_AGE_DAYS,
  REMINDER_MAX_AGE_DAYS,
};
