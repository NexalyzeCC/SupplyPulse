import { describe, it, expect } from "vitest";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { resolvePlan as resolvePlanTs, grantLabel, type PlanRow } from "../src/lib/plans";

const require = createRequire(import.meta.url);
const plan = require("../netlify/functions/lib/plan");
const { selectScheduledJobs } = require("../netlify/functions/scheduled-scan");

const NOW = new Date("2027-01-10T12:00:00Z");

const CASES: Array<[string, PlanRow | null, { tier: string; source: string }]> = [
  ["no row", null, { tier: "starter", source: "none" }],
  ["free", { tier: "starter", status: "active" }, { tier: "starter", source: "subscription" }],
  ["active Teams", { tier: "pro", status: "active" }, { tier: "pro", source: "subscription" }],
  ["lapsed Teams", { tier: "pro", status: "canceled" }, { tier: "starter", source: "none" }],
  ["past_due Business", { tier: "enterprise", status: "past_due" }, { tier: "starter", source: "none" }],
  ["unknown tier", { tier: "platinum", status: "active" }, { tier: "starter", source: "subscription" }],
  ["partner on free", { tier: "starter", status: "active", grant_tier: "pro", grant_until: "2027-04-15", grant_kind: "partner" },
    { tier: "pro", source: "grant" }],
  ["grant ends today (inclusive)", { tier: "starter", status: "active", grant_tier: "pro", grant_until: "2027-01-10", grant_kind: "partner" },
    { tier: "pro", source: "grant" }],
  ["grant ended yesterday", { tier: "starter", status: "active", grant_tier: "pro", grant_until: "2027-01-09", grant_kind: "partner" },
    { tier: "starter", source: "subscription" }],
  ["grant keeps a lapsed Stripe user", { tier: "pro", status: "canceled", grant_tier: "pro", grant_until: "2027-02-01", grant_kind: "invoice" },
    { tier: "pro", source: "grant" }],
  ["paid Business beats Teams grant", { tier: "enterprise", status: "active", grant_tier: "pro", grant_until: "2027-02-01", grant_kind: "partner" },
    { tier: "enterprise", source: "subscription" }],
  ["Business grant beats paid Teams", { tier: "pro", status: "active", grant_tier: "enterprise", grant_until: "2027-02-01", grant_kind: "partner" },
    { tier: "enterprise", source: "grant" }],
  ["grant without date is ignored", { tier: "starter", status: "active", grant_tier: "pro", grant_until: null, grant_kind: "partner" },
    { tier: "starter", source: "subscription" }],
];

describe("resolvePlan (functions) ↔ resolvePlan (UI)", () => {
  it.each(CASES)("%s", (_name, row, expected) => {
    const js = plan.resolvePlan(row, NOW);
    const ts = resolvePlanTs(row, NOW);
    expect({ tier: js.tier, source: js.source }).toEqual(expected);
    expect(ts).toEqual(js);
  });

  it("effectiveTier and suppliers.effectiveTier agree", () => {
    const { effectiveTier } = require("../netlify/functions/suppliers");
    for (const [, row, expected] of CASES) {
      // suppliers.effectiveTier uses the real clock; only compare non-date cases.
      if (!row?.grant_until) expect(effectiveTier(row)).toBe(expected.tier);
      expect(plan.effectiveTier(row, NOW)).toBe(expected.tier);
    }
  });
});

describe("grantLabel", () => {
  it("formats partner access", () => {
    expect(grantLabel({ tier: "pro", kind: "partner", until: "2027-04-15" }))
      .toBe("Partner access: Teams until 15 April 2027");
  });
  it("formats an invoiced plan", () => {
    expect(grantLabel({ tier: "enterprise", kind: "invoice", until: "2027-03-01" }))
      .toBe("Invoiced plan: Business until 1 March 2027");
  });
});

describe("Stripe webhook never touches grants", () => {
  it("stripe-webhook.js does not write grant_* columns", () => {
    const src = readFileSync(new URL("../netlify/functions/stripe-webhook.js", import.meta.url), "utf8");
    expect(src).not.toMatch(/grant_(tier|until|kind)\s*:/);
  });
});

describe("scheduled-scan with grants", () => {
  const supplier = (id: string, user: string) => ({
    id, user_id: user, created_at: "2026-12-01T00:00:00Z", last_scored_at: null,
  });

  it("scans a lapsed Stripe user who holds a running grant, at the granted tier's cap", () => {
    const suppliers = Array.from({ length: 30 }, (_, i) => supplier(`s${String(i).padStart(2, "0")}`, "u1"));
    const subs = new Map([["u1", { tier: "pro", status: "canceled", grant_tier: "pro", grant_until: "2027-04-15", grant_kind: "partner" }]]);
    const jobs = selectScheduledJobs(suppliers, subs, NOW);
    expect(jobs.length).toBe(25);
  });

  it("skips a lapsed user whose grant has ended", () => {
    const subs = new Map([["u1", { tier: "pro", status: "canceled", grant_tier: "pro", grant_until: "2027-01-01", grant_kind: "partner" }]]);
    expect(selectScheduledJobs([supplier("s1", "u1")], subs, NOW)).toEqual([]);
  });
});
