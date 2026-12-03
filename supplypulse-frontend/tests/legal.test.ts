import { describe, it, expect } from "vitest";
import { LEGAL, SUB_PROCESSORS, hasPlaceholders } from "../src/lib/legal";

describe("legal pages config", () => {
  it("detects placeholders, nested too", () => {
    expect(hasPlaceholders("[SUPPORT EMAIL]")).toBe(true);
    expect(hasPlaceholders({ a: ["ok", { b: "x [CITY] y" }] })).toBe(true);
    expect(hasPlaceholders("security@supplypulse.online")).toBe(false);
    expect(hasPlaceholders("see [1] footnote")).toBe(false);
  });

  // Launch guard: the "Draft" banner may only come off once every
  // placeholder has been filled in (and a lawyer has reviewed the pages).
  it("cannot be marked final while placeholders remain", () => {
    if (!LEGAL.isDraft) {
      expect(hasPlaceholders(LEGAL)).toBe(false);
      expect(hasPlaceholders(SUB_PROCESSORS)).toBe(false);
    }
  });

  it("keeps consent version strings short enough for the 40-char DB cut", () => {
    expect(LEGAL.termsVersion.length).toBeLessThanOrEqual(40);
    expect(LEGAL.privacyVersion.length).toBeLessThanOrEqual(40);
  });
});
