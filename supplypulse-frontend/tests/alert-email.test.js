/**
 * Alert email (lib/email-template.js): shows the change since the previous
 * score ("82 → 71"), which is what the ≥10-point drop alert is about.
 */
import { describe, it, expect } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { buildAlertEmail } = require("../netlify/functions/lib/email-template");

const SUPPLIER = { id: "s1", name: "Acme <Lanka>", alert_threshold: 40 };
const result = (extra) => ({ score: 58, direction: "deteriorating", summary: "Strike reported.", recommendations: [], scoreId: "sc1", ...extra });

describe("buildAlertEmail", () => {
  it("shows the change since the previous score", () => {
    const html = buildAlertEmail(SUPPLIER, result({ prevScore: 72 }), []);
    expect(html).toContain("72 → 58 (-14 since last scan)");
  });

  it("leaves the line out for a first score or no change", () => {
    expect(buildAlertEmail(SUPPLIER, result({ prevScore: null }), [])).not.toContain("since last scan");
    expect(buildAlertEmail(SUPPLIER, result({ prevScore: 58 }), [])).not.toContain("since last scan");
  });

  it("escapes the supplier name", () => {
    const html = buildAlertEmail(SUPPLIER, result({ prevScore: 72 }), []);
    expect(html).toContain("Acme &lt;Lanka&gt;");
    expect(html).not.toContain("Acme <Lanka>");
  });
});
