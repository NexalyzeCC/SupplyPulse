import { describe, it, expect } from "vitest";
import { createRequire } from "node:module";
import { PLANS, TIER_ORDER } from "../src/lib/plans";
import { scanStatusLabel } from "../src/lib/utils";

const require = createRequire(import.meta.url);
const { TIER_LIMITS, MANUAL_SCAN_LIMITS } = require("../netlify/functions/suppliers");

// Tier metadata is duplicated between the UI and the functions; keep them honest.
describe("plans.ts ↔ suppliers.js", () => {
  it.each(TIER_ORDER)("%s supplier limit matches TIER_LIMITS", (tier) => {
    expect(PLANS[tier].supplierLimit).toBe(TIER_LIMITS[tier]);
  });

  it("advertised on-demand scan caps match MANUAL_SCAN_LIMITS", () => {
    for (const tier of ["pro", "enterprise"] as const) {
      const line = PLANS[tier].features.find((f) => f.startsWith("On-demand scans"));
      expect(line).toContain(`${MANUAL_SCAN_LIMITS[tier]}/day`);
    }
  });

  it("no plan is unlimited", () => {
    for (const tier of TIER_ORDER) {
      expect(Number.isFinite(PLANS[tier].supplierLimit)).toBe(true);
    }
  });
});

describe("scanStatusLabel", () => {
  const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();

  it("falls back when never scored", () => {
    expect(scanStatusLabel({ scoredAt: null })).toBe("Never scanned");
    expect(scanStatusLabel({ scoredAt: undefined, fallback: "Nope" })).toBe("Nope");
  });

  it("shows the score time alone when there is no later check", () => {
    expect(scanStatusLabel({ scoredAt: hoursAgo(3), checkedAt: hoursAgo(3) })).toBe("Scored 3h ago");
  });

  it("adds the news-check time when it is newer than the score", () => {
    expect(scanStatusLabel({ scoredAt: hoursAgo(50), checkedAt: hoursAgo(2) }))
      .toBe("Scored 2 days ago · news checked 2h ago");
  });
});
