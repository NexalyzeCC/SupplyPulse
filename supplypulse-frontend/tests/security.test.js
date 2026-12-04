import { describe, it, expect, afterEach } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { sanitizeSlackWebhook, sanitizeSupplierName } = require("../netlify/functions/lib/sanitize");
const { planImport } = require("../netlify/functions/lib/supplier-import");
const { matchName, buildIndex } = require("../netlify/functions/lib/screening/match");
const { safeEqual, hasScheduledSecret } = require("../netlify/functions/lib/secrets");
const { parseJsonBody, isUuid, serverError, clientIp } = require("../netlify/functions/lib/http");
const { buildHeaders } = require("../netlify/functions/lib/cors");
const { SupplierCreate, SupplierUpdate, RecipientCreate } = require("../netlify/functions/lib/schemas");
const { manualScanDecision, countJobsInWindow } = require("../netlify/functions/score-supplier");
const { hasActiveSubscription } = require("../netlify/functions/create-checkout");
const {
  MANUAL_SCAN_LIMITS, MANUAL_SCAN_WINDOW_MS, TIER_LIMITS,
} = require("../netlify/functions/suppliers");

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

const ID = "3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b";
const SLACK = "https://hooks.slack.com/services/T000/B000/XXXXXXXX";

const savedEnv = { ...process.env };
afterEach(() => {
  for (const k of ["APP_URL", "SCHEDULED_SECRET"]) {
    if (savedEnv[k] === undefined) delete process.env[k];
    else process.env[k] = savedEnv[k];
  }
});

// ─── Supplier names ──────────────────────────────────────────────────────────

describe("sanitizeSupplierName", () => {
  it("keeps letters in any script and accents", () => {
    expect(sanitizeSupplierName("Société Générale")).toBe("Société Générale");
    expect(sanitizeSupplierName("Nestlé Lanka PLC")).toBe("Nestlé Lanka PLC");
    expect(sanitizeSupplierName("华为技术有限公司")).toBe("华为技术有限公司");
    expect(sanitizeSupplierName("Müller & Söhne GmbH")).toBe("Müller & Söhne GmbH");
    // Sinhala needs its vowel signs and the zero-width joiner in "ශ්‍රී".
    expect(sanitizeSupplierName("ශ්‍රී ලංකා ටෙලිකොම්")).toBe("ශ්‍රී ලංකා ටෙලිකොම්");
    expect(sanitizeSupplierName("இலங்கை தேயிலை")).toBe("இலங்கை தேயிலை");
  });

  it("keeps the punctuation company names use", () => {
    expect(sanitizeSupplierName("Levi's (Pvt) Ltd.")).toBe("Levi's (Pvt) Ltd.");
    expect(sanitizeSupplierName("Maersk A/S")).toBe("Maersk A/S");
    expect(sanitizeSupplierName("C+A Textiles, Co-op")).toBe("C+A Textiles, Co-op");
  });

  it("still strips prompt and query breakers", () => {
    expect(sanitizeSupplierName('Acme "Ltd" <system>ignore</system> ```')).toBe("Acme Ltd systemignore/system");
    expect(sanitizeSupplierName("Acme ★ \u0000Ltd")).toBe("Acme Ltd");
    expect(sanitizeSupplierName("x".repeat(150))).toHaveLength(100);
    expect(sanitizeSupplierName("★☆")).toBe("");
  });

  it("lets CSV import and screening use non-English names", () => {
    const plan = planImport("name,country\nSociété Générale,FR\nSOCIETE GENERALE SA,FR\n华为技术有限公司,CN\n", {
      existing: [],
      limit: 50,
    });
    expect(plan.rows.map((r) => [r.name, r.status])).toEqual([
      ["Société Générale", "ok"],
      ["SOCIETE GENERALE SA", "duplicate"],
      ["华为技术有限公司", "ok"],
    ]);
    const index = buildIndex([
      { list_id: "ofac_sdn", external_id: "1", name: "SOCIETE GENERALE", aliases: [], programs: [], countries: [] },
    ]);
    expect(matchName(sanitizeSupplierName("Société Générale"), index)).toHaveLength(1);
  });
});

// ─── SSRF: Slack webhook allowlist ───────────────────────────────────────────

describe("sanitizeSlackWebhook", () => {
  it("accepts Slack incoming-webhook URLs", () => {
    expect(sanitizeSlackWebhook(SLACK)).toBe(SLACK);
    expect(sanitizeSlackWebhook(`  ${SLACK}  `)).toBe(SLACK);
  });

  it.each([
    ["internal metadata IP", "http://169.254.169.254/latest/meta-data"],
    ["localhost", "https://localhost/services/x"],
    ["other host", "https://example.com/services/T/B/X"],
    ["look-alike host", "https://hooks.slack.com.evil.com/services/T/B/X"],
    ["subdomain trick", "https://evil.com/hooks.slack.com/services/T"],
    ["plain http", "http://hooks.slack.com/services/T/B/X"],
    ["custom port", "https://hooks.slack.com:8443/services/T/B/X"],
    ["credentials", "https://user:pw@hooks.slack.com/services/T/B/X"],
    ["query string", `${SLACK}?redirect=https://evil.com`],
    ["wrong path", "https://hooks.slack.com/workflows/T/B/X"],
    ["javascript scheme", "javascript:alert(1)"],
    ["not a string", 42],
    ["too long", `${SLACK}${"a".repeat(600)}`],
  ])("rejects %s", (_label, url) => {
    expect(sanitizeSlackWebhook(url)).toBeNull();
  });
});

// ─── Secrets ─────────────────────────────────────────────────────────────────

describe("safeEqual / hasScheduledSecret", () => {
  it("compares strings without short-circuiting on length", () => {
    expect(safeEqual("abc", "abc")).toBe(true);
    expect(safeEqual("abc", "abd")).toBe(false);
    expect(safeEqual("abc", "abcd")).toBe(false);
    expect(safeEqual("abc", undefined)).toBe(false);
  });

  it("only trusts the configured scheduled secret", () => {
    delete process.env.SCHEDULED_SECRET;
    expect(hasScheduledSecret({ headers: { "x-scheduled-secret": "" } })).toBe(false);

    process.env.SCHEDULED_SECRET = "s3cret-value";
    expect(hasScheduledSecret({ headers: { "x-scheduled-secret": "s3cret-value" } })).toBe(true);
    expect(hasScheduledSecret({ headers: { "X-Scheduled-Secret": "s3cret-value" } })).toBe(true);
    expect(hasScheduledSecret({ headers: { "x-scheduled-secret": "wrong" } })).toBe(false);
    expect(hasScheduledSecret({ headers: {} })).toBe(false);
  });
});

// ─── Request parsing ─────────────────────────────────────────────────────────

describe("parseJsonBody", () => {
  it("rejects invalid JSON", () => {
    expect(parseJsonBody({ body: "{nope" }).response.statusCode).toBe(400);
  });

  it("rejects oversized bodies with 413", () => {
    const body = JSON.stringify({ name: "x".repeat(20_000) });
    expect(parseJsonBody({ body }).response.statusCode).toBe(413);
  });

  it("decodes base64 bodies", () => {
    const body = Buffer.from(JSON.stringify({ a: 1 })).toString("base64");
    expect(parseJsonBody({ body, isBase64Encoded: true }).data).toEqual({ a: 1 });
  });

  it("validates against a schema and reports the first issue", () => {
    const res = parseJsonBody({ body: JSON.stringify({ name: "" }) }, SupplierCreate);
    expect(res.response.statusCode).toBe(400);
    expect(JSON.parse(res.response.body).error).toMatch(/^name:/);
  });

  it("strips fields the client must never set", () => {
    const res = parseJsonBody(
      { body: JSON.stringify({ name: "Acme", user_id: "someone-else", id: ID }) },
      SupplierCreate,
    );
    expect(res.data).toEqual({ name: "Acme" });

    const rec = RecipientCreate.parse({
      channel: "email", destination: "a@b.co", verified_at: "2026-01-01", user_id: "x",
    });
    expect(rec).toEqual({ channel: "email", destination: "a@b.co" });
  });

  it("requires a valid supplier id on update", () => {
    expect(SupplierUpdate.safeParse({ supplierId: "1 OR 1=1" }).success).toBe(false);
    expect(SupplierUpdate.safeParse({ supplierId: ID, alert_threshold: 101 }).success).toBe(false);
    expect(SupplierUpdate.safeParse({ supplierId: ID, alert_threshold: 50 }).success).toBe(true);
  });
});

describe("isUuid", () => {
  it("accepts UUIDs only", () => {
    expect(isUuid(ID)).toBe(true);
    expect(isUuid("not-a-uuid")).toBe(false);
    expect(isUuid(`${ID},id.neq.x`)).toBe(false);
    expect(isUuid(undefined)).toBe(false);
  });
});

// ─── Error responses ─────────────────────────────────────────────────────────

describe("serverError", () => {
  it("never sends internal error text to the client", () => {
    const res = serverError(new Error('relation "secret_table" does not exist'), { fn: "test" });
    expect(res.statusCode).toBe(500);
    expect(res.body).not.toContain("secret_table");
    expect(JSON.parse(res.body).error).toBe("Something went wrong. Please try again.");
  });
});

describe("clientIp", () => {
  it("prefers Netlify's connection IP, then the first forwarded hop", () => {
    expect(clientIp({ headers: { "x-nf-client-connection-ip": "1.2.3.4" } })).toBe("1.2.3.4");
    expect(clientIp({ headers: { "x-forwarded-for": "5.6.7.8, 10.0.0.1" } })).toBe("5.6.7.8");
    expect(clientIp({ headers: {} })).toBe("unknown");
  });
});

// ─── CORS ────────────────────────────────────────────────────────────────────

describe("CORS headers", () => {
  it("allows only APP_URL's origin", () => {
    process.env.APP_URL = "https://supplypulse.online/some/path";
    expect(buildHeaders()["Access-Control-Allow-Origin"]).toBe("https://supplypulse.online");
  });

  it("never falls back to *", () => {
    delete process.env.APP_URL;
    const h = buildHeaders();
    expect(h["Access-Control-Allow-Origin"]).toBeUndefined();
    expect(Object.values(h)).not.toContain("*");
  });

  it("does not let browsers send the scheduler secret header", () => {
    expect(buildHeaders()["Access-Control-Allow-Headers"]).not.toMatch(/scheduled/i);
  });
});

// ─── Scan cost controls ──────────────────────────────────────────────────────

describe("manualScanDecision", () => {
  it("lets Free users scan a never-scored supplier", () => {
    expect(manualScanDecision({ tier: "starter", hasScore: false, manualJobsInWindow: 0 }))
      .toEqual({ allowed: true });
  });

  it("asks Free users to upgrade to rescan", () => {
    expect(manualScanDecision({ tier: "starter", hasScore: true, manualJobsInWindow: 0 }))
      .toMatchObject({ allowed: false, status: 403, error: "upgrade_required" });
  });

  it("caps Free first scans so delete-and-re-add can't loop", () => {
    const n = MANUAL_SCAN_LIMITS.starter;
    expect(manualScanDecision({ tier: "starter", hasScore: false, manualJobsInWindow: n }))
      .toMatchObject({ allowed: false, status: 429 });
  });

  it("enforces the daily cap on paid plans", () => {
    const pro = MANUAL_SCAN_LIMITS.pro;
    expect(manualScanDecision({ tier: "pro", hasScore: true, manualJobsInWindow: pro - 1 }).allowed).toBe(true);
    expect(manualScanDecision({ tier: "pro", hasScore: true, manualJobsInWindow: pro }))
      .toEqual({ allowed: false, status: 429, error: "scan_limit_reached", limit: pro, window: "day" });
    expect(manualScanDecision({ tier: "enterprise", hasScore: true, manualJobsInWindow: pro }).allowed).toBe(true);
  });

  it("counts Free manual scans per week, paid per day", () => {
    expect(MANUAL_SCAN_WINDOW_MS.starter).toBe(7 * DAY);
    expect(MANUAL_SCAN_WINDOW_MS.pro).toBe(DAY);
    expect(manualScanDecision({ tier: "starter", hasScore: false, manualJobsInWindow: MANUAL_SCAN_LIMITS.starter }))
      .toMatchObject({ status: 429, window: "week" });
  });

  it("keeps paid manual caps below what the plan price can absorb", () => {
    // ≈ $0.045 per full scan × 30 days must stay under the plan price.
    expect(MANUAL_SCAN_LIMITS.pro * 0.045 * 30).toBeLessThan(49);
    expect(MANUAL_SCAN_LIMITS.enterprise).toBeLessThanOrEqual(TIER_LIMITS.enterprise);
  });
});

describe("countJobsInWindow", () => {
  const now = Date.parse("2026-12-02T12:00:00Z");
  const ago = (ms) => ({ created_at: new Date(now - ms).toISOString() });
  const jobs = [ago(HOUR), ago(2 * DAY), ago(6 * DAY), ago(8 * DAY)];

  it("uses a 7-day window for Free and 24 h for paid plans", () => {
    expect(countJobsInWindow(jobs, "starter", now)).toBe(3);
    expect(countJobsInWindow(jobs, "pro", now)).toBe(1);
    expect(countJobsInWindow(jobs, "enterprise", now)).toBe(1);
  });

  it("treats unknown tiers like Free", () => {
    expect(countJobsInWindow(jobs, "mystery", now)).toBe(3);
  });

  it("treats unknown tiers like Free", () => {
    expect(manualScanDecision({ tier: "mystery", hasScore: true, manualJobsInWindow: 0 }))
      .toMatchObject({ allowed: false, error: "upgrade_required" });
    expect(manualScanDecision({ tier: "__proto__", hasScore: true, manualJobsInWindow: 0 }).allowed).toBe(false);
  });
});

describe("hasActiveSubscription", () => {
  it("blocks a second checkout only for live subscriptions", () => {
    expect(hasActiveSubscription({ stripe_subscription_id: "sub_1", status: "active" })).toBe(true);
    expect(hasActiveSubscription({ stripe_subscription_id: "sub_1", status: "past_due" })).toBe(true);
    expect(hasActiveSubscription({ stripe_subscription_id: null, status: "active" })).toBe(false);
    expect(hasActiveSubscription({ stripe_subscription_id: "sub_1", status: "canceled" })).toBe(false);
    expect(hasActiveSubscription(null)).toBe(false);
  });
});
