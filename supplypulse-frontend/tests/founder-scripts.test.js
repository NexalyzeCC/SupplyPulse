import { describe, it, expect } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { parseArgs } = require("../scripts/grant-plan");
const { buildReport, table } = require("../scripts/weekly-metrics");
const { checkEnv } = require("../scripts/launch-check");

const NOW = new Date("2027-01-18T08:00:00Z");

describe("grant-plan parseArgs", () => {
  it("parses a partner grant with the Teams alias", () => {
    expect(parseArgs(["jane@acme.lk", "teams", "2027-04-15"], NOW)).toEqual({
      ok: true, action: "grant", email: "jane@acme.lk", tier: "pro", until: "2027-04-15", kind: "partner",
    });
  });

  it("parses an invoiced Business grant", () => {
    expect(parseArgs(["a@b.co", "business", "2027-12-31", "--invoice"], NOW))
      .toMatchObject({ ok: true, tier: "enterprise", kind: "invoice" });
  });

  it("parses revoke and show", () => {
    expect(parseArgs(["a@b.co", "--revoke"], NOW)).toMatchObject({ ok: true, action: "revoke" });
    expect(parseArgs(["a@b.co", "--show"], NOW)).toMatchObject({ ok: true, action: "show" });
  });

  it("rejects bad input", () => {
    expect(parseArgs([], NOW).ok).toBe(false);
    expect(parseArgs(["a@b.co", "gold", "2027-04-15"], NOW).ok).toBe(false);
    expect(parseArgs(["a@b.co", "teams", "2027-02-30"], NOW).ok).toBe(false);
    expect(parseArgs(["a@b.co", "teams", "15/04/2027"], NOW).ok).toBe(false);
    expect(parseArgs(["a@b.co", "teams", "2027-01-17"], NOW).ok).toBe(false); // past
    expect(parseArgs(["a@b.co", "teams", "2027-04-15", "--forever"], NOW).ok).toBe(false);
    expect(parseArgs(["a@b.co", "teams", "--revoke"], NOW).ok).toBe(false);
  });
});

describe("weekly-metrics buildReport", () => {
  const data = {
    users: [
      { id: "p1", email: "partner1@x.lk", created_at: "2027-01-12T00:00:00Z", last_sign_in_at: "2027-01-17T00:00:00Z" },
      { id: "p2", email: "partner2@x.lk", created_at: "2027-01-12T00:00:00Z", last_sign_in_at: "2027-01-02T00:00:00Z" },
      { id: "f1", email: "free@x.com", created_at: "2026-12-20T00:00:00Z", last_sign_in_at: null },
    ],
    subs: [
      { user_id: "p1", tier: "starter", status: "active", grant_tier: "pro", grant_until: "2027-04-15", grant_kind: "partner" },
      { user_id: "p2", tier: "starter", status: "active", grant_tier: "pro", grant_until: "2027-01-25", grant_kind: "partner" },
      { user_id: "f1", tier: "starter", status: "active" },
    ],
    suppliers: [
      { id: "s1", user_id: "p1", last_scored_at: "2027-01-13T00:00:00Z" },
      { id: "s2", user_id: "p1", last_scored_at: null },
      { id: "s3", user_id: "f1", last_scored_at: null },
    ],
    recipients: [{ user_id: "p1", channel: "email", verified_at: "2027-01-12T00:00:00Z", enabled: true }],
    prefs: [{ user_id: "p1", digest: "daily" }],
    jobs: [
      { user_id: "p1", status: "done", mode: "full", source: "import", outcome: "scored", cost_usd: 0.05, error: null },
      { user_id: "p1", status: "failed", mode: "full", source: "scheduled", outcome: null, cost_usd: 0.01, error: "Tavily 432" },
    ],
    emails: [
      { user_id: "p1", kind: "alert", status: "sent", error: null },
      { user_id: "f1", kind: "digest", status: "failed", error: "rate limited" },
    ],
    matches: [
      { id: "m1", user_id: "p1", status: "pending" },
      { id: "m2", user_id: "p1", status: "dismissed" },
    ],
    actions: [{ id: "a1", user_id: "p1", action: "reviewed", created_at: "2027-01-16T00:00:00Z" }],
  };

  const report = buildReport(data, { now: NOW, days: 7 });

  it("reports targets, partners, cost and errors", () => {
    expect(report).toContain("| Partner accounts (running) | 2 | ≥ 5 |");
    expect(report).toContain("| Partners signed in this window | 1 | ≥ 3 |");
    expect(report).toContain("| Suppliers monitored by partners | 2 | ≥ 150 |");
    expect(report).toContain("| Partner Teams | 1 | 2 | $0.06 | $0.06 |");
    expect(report).toContain("| Tavily 432 | 1 |");
    expect(report).toContain("| rate limited | 1 |");
    expect(report).toMatch(/\| partner1@x\.lk \| partner Teams → 2027-04-15 \| 2 \| 1 \| 2 \| \$0\.06 \| 1 \| 2027-01-17 \| yes \|/);
  });

  it("counts screening matches and actions", () => {
    expect(report).toContain("| Watchlist matches awaiting review | 1 |");
    expect(report).toContain("| Dismissed matches | 1 |");
    expect(report).toContain("| Actions recorded this window | 1 |");
  });

  it("lists grants ending soon", () => {
    expect(report).toContain("| partner2@x.lk | partner | Teams | 2027-01-25 | running |");
    expect(report).not.toContain("| partner1@x.lk | partner | Teams | 2027-04-15 | running |");
  });
});

describe("launch-check checkEnv", () => {
  const good = {
    EMAIL_FROM: "SupplyPulse <alerts@supplypulse.online>",
    EMAIL_DAILY_BUDGET: "1000",
    RESEND_API_KEY: "re_x",
    APP_URL: "https://supplypulse.online",
    URL: "https://supplypulse.online/",
    TAVILY_API_KEY: "t",
    SERPER_API_KEY: "s",
    SENTRY_DSN: "https://x@sentry.io/1",
    SCHEDULED_SECRET: "x".repeat(40),
    EMAIL_TOKEN_SECRET: "y".repeat(40),
  };

  it("passes a correct production env", () => {
    expect(checkEnv(good).filter((r) => !r.ok)).toEqual([]);
  });

  it("flags the Resend test sender, low budget and live checkout", () => {
    const failed = checkEnv({ ...good, EMAIL_FROM: undefined, EMAIL_DAILY_BUDGET: "100", NEXT_PUBLIC_CHECKOUT_ENABLED: "1" })
      .filter((r) => !r.ok).map((r) => r.name);
    expect(failed).toEqual([
      "EMAIL_FROM uses the verified domain",
      "EMAIL_DAILY_BUDGET raised above the free 100/day",
      "Stripe checkout hidden (NEXT_PUBLIC_CHECKOUT_ENABLED not 1)",
    ]);
  });
});

describe("weekly-metrics table", () => {
  it("escapes backslashes before pipes and keeps each row on one line", () => {
    const out = table(["Error", "Jobs"], [[String.raw`path C:\tmp\ `.trim(), 1], ["a | b\nnext", 2]]);
    expect(out.split("\n")[2]).toBe(String.raw`| path C:\\tmp\\ | 1 |`);
    expect(out.split("\n")[3]).toBe(String.raw`| a \| b next | 2 |`);
  });
});
