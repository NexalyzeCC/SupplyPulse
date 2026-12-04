import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const digest = require("../netlify/functions/lib/digest");
const { verifyToken } = require("../netlify/functions/lib/email");
const { digestEmail } = require("../netlify/functions/lib/email-templates");
const unsubscribe = require("../netlify/functions/email-unsubscribe");

let saved;
beforeEach(() => {
  saved = { APP_URL: process.env.APP_URL, EMAIL_TOKEN_SECRET: process.env.EMAIL_TOKEN_SECRET };
  process.env.APP_URL = "https://app.example.com";
  process.env.EMAIL_TOKEN_SECRET = "digest-test-secret-".padEnd(40, "z");
});
afterEach(() => {
  for (const [k, v] of Object.entries(saved)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

const MONDAY  = new Date("2026-11-30T09:00:00Z");
const TUESDAY = new Date("2026-12-01T09:00:00Z");
const DAY = 24 * 60 * 60 * 1000;

// ─── Frequency rules ─────────────────────────────────────────────────────────

describe("digestFrequency", () => {
  it("defaults to weekly when there is no preference", () => {
    expect(digest.digestFrequency(undefined, "starter")).toBe("weekly");
    expect(digest.digestFrequency("garbage", "pro")).toBe("weekly");
  });

  it("honours off and weekly on every plan", () => {
    expect(digest.digestFrequency("off", "enterprise")).toBe("off");
    expect(digest.digestFrequency("weekly", "pro")).toBe("weekly");
  });

  it("allows daily only on paid plans", () => {
    expect(digest.digestFrequency("daily", "pro")).toBe("daily");
    expect(digest.digestFrequency("daily", "enterprise")).toBe("daily");
    expect(digest.digestFrequency("daily", "starter")).toBe("weekly");
  });
});

describe("isDigestDue", () => {
  it("sends weekly digests on Mondays only", () => {
    expect(digest.isDigestDue("weekly", MONDAY)).toBe(true);
    expect(digest.isDigestDue("weekly", TUESDAY)).toBe(false);
  });

  it("sends daily digests every day and never when off", () => {
    expect(digest.isDigestDue("daily", TUESDAY)).toBe(true);
    expect(digest.isDigestDue("off", MONDAY)).toBe(false);
  });
});

describe("periodStart", () => {
  it("looks back 1 day for daily and 7 for weekly", () => {
    expect(digest.periodStart("daily", TUESDAY).getTime()).toBe(TUESDAY.getTime() - DAY);
    expect(digest.periodStart("weekly", MONDAY).getTime()).toBe(MONDAY.getTime() - 7 * DAY);
  });
});

// ─── Summaries ───────────────────────────────────────────────────────────────

describe("summarizeSuppliers", () => {
  const start = new Date("2026-11-23T09:00:00Z");
  const suppliers = [
    { id: "a", name: "Acme" },
    { id: "b", name: "Beta" },
    { id: "c", name: "Cobalt" },
    { id: "d", name: "Delta" },
  ];
  const scores = [
    // Acme: 80 before the period, 62 now → −18
    { supplier_id: "a", score: 80, direction: "stable", created_at: "2026-11-20T06:00:00Z" },
    { supplier_id: "a", score: 62, direction: "deteriorating", created_at: "2026-11-30T06:00:00Z" },
    // Beta: first ever score inside the period → no change
    { supplier_id: "b", score: 35, direction: "deteriorating", created_at: "2026-11-29T06:00:00Z" },
    // Cobalt: only an old score → shown, no change
    { supplier_id: "c", score: 90, direction: "improving", created_at: "2026-11-10T06:00:00Z" },
    // Delta: never scanned
  ];

  it("computes latest score and change against the newest pre-period score", () => {
    const rows = digest.summarizeSuppliers(suppliers, scores, start);
    const acme = rows.find((r) => r.name === "Acme");
    expect(acme).toEqual({ name: "Acme", score: 62, change: -18, direction: "deteriorating" });
    expect(rows.find((r) => r.name === "Beta").change).toBeNull();
    expect(rows.find((r) => r.name === "Cobalt")).toMatchObject({ score: 90, change: null });
  });

  it("sorts riskiest first and puts never-scanned suppliers last", () => {
    const rows = digest.summarizeSuppliers(suppliers, scores, start);
    expect(rows.map((r) => r.name)).toEqual(["Beta", "Acme", "Cobalt", "Delta"]);
    expect(rows[3]).toEqual({ name: "Delta", score: null, change: null, direction: null });
  });

  it("does not depend on the input order of scores", () => {
    const reversed = digest.summarizeSuppliers(suppliers, [...scores].reverse(), start);
    expect(reversed).toEqual(digest.summarizeSuppliers(suppliers, scores, start));
  });
});

// ─── Unsubscribe links ───────────────────────────────────────────────────────

describe("unsubscribe links", () => {
  it("embeds a signed token for the user", () => {
    const url = digest.unsubscribeUrl("user-42");
    expect(url.startsWith("https://app.example.com/api/email-unsubscribe?token=")).toBe(true);
    const token = decodeURIComponent(url.split("token=")[1]);
    expect(verifyToken(token, "unsubscribe")).toEqual({ u: "user-42" });
  });

  it("marks monthly-report links so they turn off only that email", () => {
    const url = digest.unsubscribeUrl("user-42", "report");
    const token = decodeURIComponent(url.split("token=")[1]);
    expect(verifyToken(token, "unsubscribe")).toEqual({ u: "user-42", k: "report" });
  });

  it("builds RFC 8058 one-click headers", () => {
    expect(digest.unsubscribeHeaders("https://x/u")).toEqual({
      "List-Unsubscribe": "<https://x/u>",
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    });
  });
});

describe("email-unsubscribe handler", () => {
  it("rejects invalid tokens", async () => {
    const res = await unsubscribe.handler({ httpMethod: "GET", queryStringParameters: { token: "nope" } });
    expect(res.statusCode).toBe(400);
    expect(res.body).toContain("Link invalid");
  });

  it("shows a confirm button on GET without changing anything", async () => {
    const token = decodeURIComponent(digest.unsubscribeUrl("user-42").split("token=")[1]);
    const res = await unsubscribe.handler({ httpMethod: "GET", queryStringParameters: { token } });
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain('method="POST"');
    expect(res.body).toContain("Unsubscribe");
  });

  it("names the monthly report on a report link", async () => {
    const token = decodeURIComponent(digest.unsubscribeUrl("user-42", "report").split("token=")[1]);
    const res = await unsubscribe.handler({ httpMethod: "GET", queryStringParameters: { token } });
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain("monthly report");
  });

  it("rejects a POST without a valid token", async () => {
    const res = await unsubscribe.handler({ httpMethod: "POST", body: "List-Unsubscribe=One-Click" });
    expect(res.statusCode).toBe(400);
  });

  it("rejects other methods", async () => {
    expect((await unsubscribe.handler({ httpMethod: "DELETE" })).statusCode).toBe(405);
  });
});

// ─── Digest email ────────────────────────────────────────────────────────────

describe("digestEmail", () => {
  const rows = [
    { name: "Beta <script>", score: 35, change: null },
    { name: "Acme", score: 62, change: -18 },
    { name: "Delta", score: null, change: null },
  ];

  it("summarises risk in the subject", () => {
    const { subject } = digestEmail({ frequency: "weekly", rows, alertsCount: 2, unsubscribeUrl: "https://u" });
    expect(subject).toBe("Your weekly SupplyPulse digest: 1 supplier at risk");

    const calm = digestEmail({
      frequency: "daily",
      rows: [{ name: "Acme", score: 88, change: 3 }],
      alertsCount: 0,
      unsubscribeUrl: "https://u",
    });
    expect(calm.subject).toBe("Your daily SupplyPulse digest: all suppliers stable");
  });

  it("escapes supplier names and includes change, unsubscribe and dashboard links", () => {
    const { html, text } = digestEmail({
      frequency: "weekly", rows, alertsCount: 2, unsubscribeUrl: "https://app.example.com/api/email-unsubscribe?token=t",
    });
    expect(html).not.toContain("<script>");
    expect(html).toContain("Beta &lt;script&gt;");
    expect(html).toContain("−18");
    expect(html).toContain("not scanned");
    expect(html).toContain("https://app.example.com/api/email-unsubscribe?token=t");
    expect(html).toContain("https://app.example.com/dashboard");
    expect(text).toContain("2 alerts this week");
    expect(text).toContain("Unsubscribe: https://app.example.com/api/email-unsubscribe?token=t");
  });
});
