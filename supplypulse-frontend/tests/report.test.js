/**
 * Monthly due-diligence report (build plan S6): month helpers, the report
 * builder and — most important — that "No adverse findings across N
 * sources" appears only when it is true and coverage was complete.
 */
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

const report = require("../netlify/functions/lib/report");
const { availableMonths } = require("../netlify/functions/report");
const { planRun } = require("../netlify/functions/send-monthly-report");
const { monthlyReportEmail } = require("../netlify/functions/lib/email-templates");

const MONTH = "2026-11";
const AFTER = new Date("2026-12-01T08:00:00Z");

const LISTS = [
  { id: "ofac_sdn", name: "OFAC SDN", publisher: "US Treasury", entry_count: 10000, last_synced_at: "2026-11-30T01:30:00Z" },
  { id: "uk", name: "UK Sanctions List", publisher: "UK FCDO", entry_count: 1700, last_synced_at: "2026-11-30T01:31:00Z" },
];

function base(overrides = {}) {
  return {
    month: MONTH,
    now: AFTER,
    suppliers: [
      { id: "s1", name: "Acme Lanka", country: "LK", created_at: "2026-10-01T00:00:00Z", last_screened_at: "2026-11-30T02:00:00Z" },
      { id: "s2", name: "Beta Textiles", country: "BD", created_at: "2026-10-01T00:00:00Z", last_screened_at: "2026-11-30T02:00:00Z" },
    ],
    scores: [
      { id: "old1", supplier_id: "s1", score: 80, created_at: "2026-10-20T06:00:00Z" },
      { id: "sc1", supplier_id: "s1", score: 72, created_at: "2026-11-02T06:00:00Z" },
      { id: "sc2", supplier_id: "s2", score: 90, created_at: "2026-11-02T06:00:00Z" },
    ],
    signals: [
      { score_id: "sc1", type: "financial", severity: "low", summary: "Results announced", source_url: "https://www.news.lk/a" },
      { score_id: "sc2", type: "news", severity: "low", summary: "New factory", source_url: "https://example.com/b" },
      { score_id: "old1", type: "legal", severity: "high", summary: "October lawsuit", source_url: "https://old.example/c" },
    ],
    jobs: [
      { supplier_id: "s1", mode: "full", outcome: "scored", finished_at: "2026-11-02T06:01:00Z" },
      { supplier_id: "s2", mode: "full", outcome: "scored", finished_at: "2026-11-02T06:02:00Z" },
      { supplier_id: "s1", mode: "light", outcome: "checked", finished_at: "2026-11-03T06:00:00Z" },
    ],
    lists: LISTS,
    matches: [],
    actions: [],
    ...overrides,
  };
}

// ─── Months ──────────────────────────────────────────────────────────────────

describe("month helpers", () => {
  it("validates and ranges a month in UTC", () => {
    expect(report.isMonthKey("2026-11")).toBe(true);
    expect(report.isMonthKey("2026-13")).toBe(false);
    expect(report.isMonthKey("2026-1")).toBe(false);
    const { start, end } = report.monthRange("2026-12");
    expect(start.toISOString()).toBe("2026-12-01T00:00:00.000Z");
    expect(end.toISOString()).toBe("2027-01-01T00:00:00.000Z");
  });

  it("finds the previous month across a year boundary", () => {
    expect(report.previousMonthKey(new Date("2027-01-01T07:00:00Z"))).toBe("2026-12");
    expect(report.monthLabel("2026-11")).toBe("November 2026");
  });

  it("lists recent months newest first", () => {
    expect(report.recentMonths(3, new Date("2027-01-15T00:00:00Z"))).toEqual(["2027-01", "2026-12", "2026-11"]);
  });
});

// ─── Statement ───────────────────────────────────────────────────────────────

describe("buildReport statement", () => {
  it("says 'no adverse findings across N sources' only when every check ran", () => {
    const r = report.buildReport(base());
    expect(r.statement.kind).toBe("clear");
    // 2 news sites from this month's signals + 2 watchlists.
    expect(r.statement.text).toMatch(/^No adverse findings across 4 sources \(2 news sources found in 3 scans, and 2 watchlists\)\.$/);
  });

  it("reports findings instead when a medium+ signal was found", () => {
    const r = report.buildReport(base({
      signals: [{ score_id: "sc1", type: "forced_labour", severity: "high", summary: "Raid", source_url: "https://x.org/1" }],
    }));
    expect(r.statement.kind).toBe("findings");
    expect(r.statement.text).toMatch(/^1 adverse finding/);
    expect(r.statement.text).not.toMatch(/No adverse findings/);
  });

  it("reports pending and confirmed watchlist matches as findings", () => {
    const r = report.buildReport(base({
      matches: [
        { supplier_id: "s2", list_id: "uk", entry_name: "BETA TEXTILES LLC", status: "pending", first_seen_at: "2026-11-10T00:00:00Z" },
        { supplier_id: "s1", list_id: "ofac_sdn", entry_name: "ACME", status: "confirmed", first_seen_at: "2026-11-10T00:00:00Z" },
      ],
    }));
    expect(r.statement.kind).toBe("findings");
    expect(r.statement.text).toContain("1 confirmed watchlist match");
    expect(r.statement.text).toContain("1 potential watchlist match awaiting review");
    expect(r.suppliers.find((s) => s.id === "s1").screening).toBe("confirmed");
    expect(r.suppliers.find((s) => s.id === "s2").screening).toBe("pending");
  });

  it("treats dismissed matches as cleared, but counts them", () => {
    const r = report.buildReport(base({
      matches: [{ supplier_id: "s1", list_id: "uk", entry_name: "ACME", status: "dismissed", first_seen_at: "2026-11-10T00:00:00Z" }],
    }));
    expect(r.statement.kind).toBe("clear");
    expect(r.summary.dismissedMatches).toBe(1);
    expect(r.suppliers[0].matches).toEqual([]);
  });

  it("is incomplete when a supplier wasn't scanned", () => {
    const r = report.buildReport(base({ jobs: [], scores: [], signals: [] }));
    expect(r.statement.kind).toBe("incomplete");
    expect(r.statement.text).toContain("2 suppliers were not scanned");
  });

  it("is incomplete when a watchlist was never downloaded", () => {
    const r = report.buildReport(base({ lists: [LISTS[0], { ...LISTS[1], last_synced_at: null }] }));
    expect(r.statement.kind).toBe("incomplete");
    expect(r.statement.text).toContain("not every watchlist could be downloaded");
  });

  it("is incomplete when a supplier hasn't been screened", () => {
    const input = base();
    input.suppliers[1] = { ...input.suppliers[1], last_screened_at: null };
    const r = report.buildReport(input);
    expect(r.statement.kind).toBe("incomplete");
    expect(r.statement.text).toContain("1 supplier has not been screened");
  });

  it("is empty with no suppliers", () => {
    expect(report.buildReport(base({ suppliers: [] })).statement.kind).toBe("empty");
  });

  it("marks the current month as partial", () => {
    const r = report.buildReport(base({ now: new Date("2026-11-20T00:00:00Z") }));
    expect(r.partial).toBe(true);
    expect(r.statement.text).toMatch(/so far this month\.$/);
  });
});

// ─── Content ─────────────────────────────────────────────────────────────────

describe("buildReport content", () => {
  it("uses only this month's signals, scores the change against the prior score", () => {
    const r = report.buildReport(base());
    expect(r.summary.findings).toBe(2); // the October lawsuit is excluded
    const acme = r.suppliers.find((s) => s.id === "s1");
    expect(acme).toMatchObject({ score: 72, change: -8, scanned: true });
    expect(r.suppliers.find((s) => s.id === "s2").change).toBeNull();
  });

  it("leaves out suppliers added after the month", () => {
    const input = base();
    input.suppliers.push({ id: "s3", name: "Later", created_at: "2026-12-01T00:00:01Z", last_screened_at: null });
    expect(report.buildReport(input).suppliers.map((s) => s.id)).toEqual(["s1", "s2"]);
  });

  it("counts findings by category with adverse ones first", () => {
    const r = report.buildReport(base({
      signals: [
        { score_id: "sc1", type: "news", severity: "low", summary: "a" },
        { score_id: "sc1", type: "news", severity: "low", summary: "b" },
        { score_id: "sc2", type: "health_safety", severity: "critical", summary: "Fire" },
      ],
    }));
    expect(r.categories[0]).toEqual({ key: "health_safety", label: expect.any(String), findings: 1, adverse: 1 });
    expect(r.categories[1]).toMatchObject({ key: "news", findings: 2, adverse: 0 });
    expect(r.suppliers.find((s) => s.id === "s2").topFindings[0]).toMatchObject({ severity: "critical", summary: "Fire" });
  });

  it("lists the month's actions newest first with labels", () => {
    const r = report.buildReport(base({
      actions: [
        { supplier_id: "s1", supplier_name: "Acme Lanka", action: "reviewed", actor_name: "Nimal", created_at: "2026-11-05T00:00:00Z" },
        { supplier_id: "s1", supplier_name: "Acme Lanka", action: "escalated", actor_name: "Nimal", created_at: "2026-11-06T00:00:00Z" },
        { supplier_id: "s1", supplier_name: "Acme Lanka", action: "resolved", actor_name: "Nimal", created_at: "2026-12-02T00:00:00Z" },
      ],
    }));
    expect(r.actions.map((a) => a.action)).toEqual(["escalated", "reviewed"]);
    expect(r.actions[0].actionLabel).toBeTruthy();
    expect(r.summary.actions).toBe(2);
    expect(r.suppliers.find((s) => s.id === "s1").actions).toBe(2);
  });
});

// ─── Endpoint and sender helpers ─────────────────────────────────────────────

describe("availableMonths", () => {
  it("offers months from the first supplier onwards, plus saved ones", () => {
    const out = availableMonths({
      now: new Date("2026-12-04T00:00:00Z"),
      firstSupplierAt: "2026-10-15T00:00:00Z",
      savedMonths: ["2026-11"],
    });
    expect(out.map((m) => m.month)).toEqual(["2026-12", "2026-11", "2026-10"]);
    expect(out[0]).toMatchObject({ partial: true, saved: false });
    expect(out[1]).toMatchObject({ partial: false, saved: true, label: "November 2026" });
  });
});

describe("send-monthly-report planRun", () => {
  it("saves missing snapshots and emails only those not yet emailed or opted out", () => {
    const out = planRun({
      userIds: ["a", "b", "c", "d"],
      saved: new Set(["b", "c", "d"]),
      emailed: new Set(["c"]),
      optedOut: new Set(["d"]),
    });
    expect(out).toEqual([
      { userId: "a", save: true, email: true },
      { userId: "b", save: false, email: true },
    ]);
  });
});

describe("monthlyReportEmail", () => {
  let saved;
  beforeEach(() => { saved = process.env.APP_URL; process.env.APP_URL = "https://app.example.com"; });
  afterEach(() => { if (saved === undefined) delete process.env.APP_URL; else process.env.APP_URL = saved; });

  it("links to the report, includes the statement and an unsubscribe link", () => {
    const r = report.buildReport(base());
    const { subject, html, text } = monthlyReportEmail({ report: r, unsubscribeUrl: "https://u/x" });
    expect(subject).toBe("Your November 2026 supplier due-diligence report");
    expect(html).toContain("https://app.example.com/reports/2026-11");
    expect(html).toContain("No adverse findings across 4 sources");
    expect(html).toContain("not determinations");
    expect(text).toContain("Unsubscribe: https://u/x");
    expect(text).not.toContain("<");
  });
});
