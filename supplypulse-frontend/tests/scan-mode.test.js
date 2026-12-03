import { describe, it, expect, afterEach } from "vitest";
import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";

const require = createRequire(import.meta.url);
const {
  staggerDay, pickScanMode, normalizeUrl, lightQuery, shouldEscalate, sameUtcDay,
} = require("../netlify/functions/lib/agent/scan-mode");
const { buildTavilyBody } = require("../netlify/functions/lib/agent/tools/webSearch");
const { selectScheduledJobs } = require("../netlify/functions/scheduled-scan");

const DAY = 24 * 60 * 60 * 1000;
const MONDAY = new Date("2026-11-30T06:00:00Z");   // a Monday
const TUESDAY = new Date("2026-12-01T06:00:00Z");
const daysBefore = (d, n) => new Date(d.getTime() - n * DAY).toISOString();

/** A supplier id whose stagger day is `day`. */
function idWithStagger(day) {
  for (;;) {
    const id = randomUUID();
    if (staggerDay(id) === day) return id;
  }
}

describe("staggerDay", () => {
  it("is deterministic and within 0–6", () => {
    const id = randomUUID();
    expect(staggerDay(id)).toBe(staggerDay(id));
    expect(staggerDay(id)).toBeGreaterThanOrEqual(0);
    expect(staggerDay(id)).toBeLessThanOrEqual(6);
  });

  it("spreads suppliers roughly evenly across the week", () => {
    const counts = Array(7).fill(0);
    for (let i = 0; i < 7000; i++) counts[staggerDay(randomUUID())]++;
    for (const c of counts) {
      expect(c).toBeGreaterThan(900);
      expect(c).toBeLessThan(1100);
    }
  });
});

describe("pickScanMode", () => {
  it("Free: full on Mondays, nothing on other days", () => {
    const base = { tier: "starter", supplierId: randomUUID(), lastScoredAt: daysBefore(MONDAY, 7) };
    expect(pickScanMode({ ...base, now: MONDAY })).toBe("full");
    expect(pickScanMode({ ...base, now: TUESDAY })).toBeNull();
  });

  it("Free: skips Monday when it was scored in the last 2 days", () => {
    expect(pickScanMode({
      tier: "starter", supplierId: randomUUID(), lastScoredAt: daysBefore(MONDAY, 1), now: MONDAY,
    })).toBeNull();
  });

  it("treats unknown tiers like Free", () => {
    expect(pickScanMode({ tier: "mystery", supplierId: randomUUID(), lastScoredAt: null, now: TUESDAY }))
      .toBeNull();
  });

  it("paid: never-scored or overdue suppliers get a full scan", () => {
    const id = idWithStagger((TUESDAY.getUTCDay() + 3) % 7);
    expect(pickScanMode({ tier: "pro", supplierId: id, lastScoredAt: null, now: TUESDAY })).toBe("full");
    expect(pickScanMode({ tier: "pro", supplierId: id, lastScoredAt: daysBefore(TUESDAY, 8), now: TUESDAY }))
      .toBe("full");
  });

  it("paid: full on the stagger day, light otherwise", () => {
    const today = idWithStagger(TUESDAY.getUTCDay());
    const other = idWithStagger((TUESDAY.getUTCDay() + 1) % 7);
    const scored = daysBefore(TUESDAY, 3);
    expect(pickScanMode({ tier: "enterprise", supplierId: today, lastScoredAt: scored, now: TUESDAY })).toBe("full");
    expect(pickScanMode({ tier: "enterprise", supplierId: other, lastScoredAt: scored, now: TUESDAY })).toBe("light");
  });

  it("paid: no second full scan on the stagger day right after an escalation", () => {
    const today = idWithStagger(TUESDAY.getUTCDay());
    expect(pickScanMode({ tier: "pro", supplierId: today, lastScoredAt: daysBefore(TUESDAY, 1), now: TUESDAY }))
      .toBe("light");
  });

  it("SCAN_LIGHT_MODE=0 rollback restores daily full scans", () => {
    const other = idWithStagger((TUESDAY.getUTCDay() + 1) % 7);
    expect(pickScanMode({
      tier: "pro", supplierId: other, lastScoredAt: daysBefore(TUESDAY, 3), now: TUESDAY, lightEnabled: false,
    })).toBe("full");
  });
});

describe("normalizeUrl", () => {
  it("ignores www, case, query, hash and trailing slash", () => {
    expect(normalizeUrl("https://WWW.Example.com/News/Item/?utm=x#top"))
      .toBe(normalizeUrl("http://example.com/News/Item"));
  });

  it("returns null for empty input", () => {
    expect(normalizeUrl(null)).toBeNull();
    expect(normalizeUrl("")).toBeNull();
  });
});

describe("shouldEscalate", () => {
  const known = new Set([normalizeUrl("https://news.example.com/old-story")]);
  const sig = (o) => ({ severity: "high", confidence: 80, source_url: "https://news.example.com/new-story", ...o });

  it("escalates on a new material signal", () => {
    expect(shouldEscalate([sig()], known)).toBe(true);
    expect(shouldEscalate([sig({ severity: "medium" })], known)).toBe(true);
  });

  it("ignores low severity, low confidence and already-seen URLs", () => {
    expect(shouldEscalate([sig({ severity: "low" })], known)).toBe(false);
    expect(shouldEscalate([sig({ confidence: 30 })], known)).toBe(false);
    expect(shouldEscalate([sig({ source_url: "https://www.news.example.com/old-story/" })], known)).toBe(false);
  });

  it("only escalates URL-less signals when severe", () => {
    expect(shouldEscalate([sig({ source_url: null, severity: "medium" })], known)).toBe(false);
    expect(shouldEscalate([sig({ source_url: null, severity: "critical" })], known)).toBe(true);
  });

  it("handles empty input", () => {
    expect(shouldEscalate([], known)).toBe(false);
    expect(shouldEscalate(undefined)).toBe(false);
  });
});

describe("helpers", () => {
  it("lightQuery quotes the supplier name", () => {
    expect(lightQuery("Acme Textiles")).toBe('"Acme Textiles"');
  });

  it("sameUtcDay compares calendar days in UTC", () => {
    expect(sameUtcDay("2026-12-01T00:10:00Z", "2026-12-01T23:50:00Z")).toBe(true);
    expect(sameUtcDay("2026-12-01T23:50:00Z", "2026-12-02T00:10:00Z")).toBe(false);
    expect(sameUtcDay(null, "2026-12-01T00:00:00Z")).toBe(false);
  });
});

describe("buildTavilyBody", () => {
  const saved = process.env.TAVILY_SEARCH_DEPTH;
  afterEach(() => {
    if (saved === undefined) delete process.env.TAVILY_SEARCH_DEPTH;
    else process.env.TAVILY_SEARCH_DEPTH = saved;
  });

  it("defaults to basic depth (1 credit) and asks for published dates", () => {
    delete process.env.TAVILY_SEARCH_DEPTH;
    const body = buildTavilyBody("acme");
    expect(body).toMatchObject({ query: "acme", search_depth: "basic", max_results: 5, include_published_date: true });
    expect(body).not.toHaveProperty("api_key");
    expect(body).not.toHaveProperty("topic");
  });

  it("honours TAVILY_SEARCH_DEPTH and rejects junk values", () => {
    process.env.TAVILY_SEARCH_DEPTH = "advanced";
    expect(buildTavilyBody("q").search_depth).toBe("advanced");
    process.env.TAVILY_SEARCH_DEPTH = "turbo";
    expect(buildTavilyBody("q").search_depth).toBe("basic");
  });

  it("sets news topic and time range for light checks", () => {
    expect(buildTavilyBody("q", { topic: "news", timeRange: "week" }))
      .toMatchObject({ topic: "news", time_range: "week" });
    expect(buildTavilyBody("q", { topic: "bogus", timeRange: "decade" })).not.toHaveProperty("topic");
  });
});

describe("selectScheduledJobs", () => {
  const sup = (id, user, createdDaysAgo, lastScoredAt = null) => ({
    id, user_id: user, created_at: daysBefore(TUESDAY, createdDaysAgo), last_scored_at: lastScoredAt,
  });

  it("skips users without an active subscription", () => {
    const subs = new Map([
      ["u1", { tier: "pro", status: "canceled" }],
    ]);
    expect(selectScheduledJobs([sup(randomUUID(), "u1", 10), sup(randomUUID(), "u2", 10)], subs, TUESDAY))
      .toEqual([]);
  });

  it("caps a downgraded account at its plan limit, oldest suppliers first", () => {
    const suppliers = Array.from({ length: 25 }, (_, i) => sup(randomUUID(), "u1", 100 - i));
    const subs = new Map([["u1", { tier: "starter", status: "active" }]]);
    const jobs = selectScheduledJobs(suppliers, subs, MONDAY);
    expect(jobs).toHaveLength(3);
    expect(jobs.map((j) => j.supplier_id)).toEqual(suppliers.slice(0, 3).map((s) => s.id));
    expect(jobs.every((j) => j.mode === "full")).toBe(true);
  });

  it("assigns light and full modes for paid accounts", () => {
    const light = sup(idWithStagger((TUESDAY.getUTCDay() + 2) % 7), "u1", 30, daysBefore(TUESDAY, 3));
    const fresh = sup(randomUUID(), "u1", 1, null);
    const subs = new Map([["u1", { tier: "pro", status: "active" }]]);
    const jobs = selectScheduledJobs([light, fresh], subs, TUESDAY);
    expect(jobs).toEqual(expect.arrayContaining([
      { supplier_id: light.id, user_id: "u1", mode: "light" },
      { supplier_id: fresh.id, user_id: "u1", mode: "full" },
    ]));
  });

  it("schedules nothing for Free accounts outside Mondays", () => {
    const subs = new Map([["u1", { tier: "starter", status: "active" }]]);
    expect(selectScheduledJobs([sup(randomUUID(), "u1", 30)], subs, TUESDAY)).toEqual([]);
  });
});
