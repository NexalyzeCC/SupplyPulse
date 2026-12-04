/**
 * Onboarding (build plan S3/S6): the dashboard checklist (src/lib/onboarding.ts)
 * and the day-3 reminder (netlify/functions/lib/onboarding.js) must list the
 * same steps; the reminder goes out once, only when setup is unfinished.
 * Also covers the coverage label thresholds (src/lib/coverage.ts).
 */
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { createRequire } from "node:module";
import { onboardingSteps as uiSteps } from "@/lib/onboarding";
import { coverageLevel, toCoverage } from "@/lib/coverage";

const require = createRequire(import.meta.url);
const js = require("../netlify/functions/lib/onboarding");
const { onboardingReminderEmail } = require("../netlify/functions/lib/email-templates");

const STATES = [
  { supplierCount: 0, scoredCount: 0, verifiedEmail: false, digestChosen: false },
  { supplierCount: 4, scoredCount: 2, verifiedEmail: true, digestChosen: false },
  { supplierCount: 4, scoredCount: 4, verifiedEmail: true, digestChosen: true },
];

describe("onboarding steps parity", () => {
  it.each(STATES)("UI and email agree for %o", (state) => {
    const pick = (s: { key: string; label: string; href: string; done: boolean }) =>
      ({ key: s.key, label: s.label, href: s.href, done: s.done });
    expect(js.onboardingSteps(state).map(pick)).toEqual(uiSteps(state).map(pick));
  });
});

describe("day-3 reminder", () => {
  const now = new Date("2026-12-04T14:00:00Z");
  const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString();

  it("targets accounts 3 to 5 days old", () => {
    expect(js.inReminderWindow(daysAgo(2.9), now)).toBe(false);
    expect(js.inReminderWindow(daysAgo(3), now)).toBe(true);
    expect(js.inReminderWindow(daysAgo(4.9), now)).toBe(true);
    expect(js.inReminderWindow(daysAgo(5), now)).toBe(false);
  });

  it("is sent only when a step the user controls is unfinished", () => {
    expect(js.needsReminder(js.onboardingSteps(STATES[0]))).toBe(true);
    expect(js.needsReminder(js.onboardingSteps(STATES[1]))).toBe(true); // digest not chosen
    expect(js.needsReminder(js.onboardingSteps(STATES[2]))).toBe(false);
    // Waiting for the first score alone isn't worth an email.
    expect(js.needsReminder(js.onboardingSteps({ ...STATES[2], scoredCount: 0 }))).toBe(false);
  });

  describe("email", () => {
    let saved: string | undefined;
    beforeEach(() => { saved = process.env.APP_URL; process.env.APP_URL = "https://app.example.com"; });
    afterEach(() => { if (saved === undefined) delete process.env.APP_URL; else process.env.APP_URL = saved; });

    it("links the unfinished steps and leads with suppliers when none were added", () => {
      const { subject, html, text } = onboardingReminderEmail({ steps: js.onboardingSteps(STATES[0]) });
      expect(subject).toBe("Add your suppliers to start monitoring");
      expect(html).toContain("https://app.example.com/suppliers/import");
      expect(text).toContain("[ ] Add or import your suppliers — https://app.example.com/suppliers/import");
    });

    it("marks finished steps as done", () => {
      const { subject, text } = onboardingReminderEmail({ steps: js.onboardingSteps(STATES[1]) });
      expect(subject).toBe("A few steps left to finish setting up SupplyPulse");
      expect(text).toContain("[x] Add or import your suppliers");
    });
  });
});

describe("coverage label", () => {
  it("is good only with 3+ signals from 3+ sites", () => {
    expect(coverageLevel(3, 3)).toBe("good");
    expect(coverageLevel(10, 2)).toBe("limited");
    expect(coverageLevel(1, 1)).toBe("limited");
    expect(coverageLevel(0, 0)).toBe("low");
  });

  it("treats a missing RPC row as low coverage", () => {
    expect(toCoverage(undefined).level).toBe("low");
  });
});
