import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const email = require("../netlify/functions/lib/email");
const layout = require("../netlify/functions/lib/email-layout");

// ─── Env isolation ───────────────────────────────────────────────────────────

const ENV_KEYS = [
  "APP_URL", "URL", "NEXT_PUBLIC_SITE_URL",
  "EMAIL_TOKEN_SECRET", "EMAIL_DAILY_BUDGET", "EMAIL_FROM", "RESEND_API_KEY",
];
let savedEnv;

beforeEach(() => {
  savedEnv = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));
  ENV_KEYS.forEach((k) => delete process.env[k]);
  process.env.EMAIL_TOKEN_SECRET = "test-secret-".padEnd(40, "x");
  vi.spyOn(console, "log").mockImplementation(() => {});  // logEvent noise
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  for (const [k, v] of Object.entries(savedEnv)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  vi.useRealTimers();
  vi.restoreAllMocks();
});

// ─── Fakes ───────────────────────────────────────────────────────────────────

/** Minimal stand-in for the supabase-js calls sendEmail makes on email_log. */
function fakeSupabase({ claimError = null, sentToday = 0, countError = null } = {}) {
  const calls = { inserts: [], updates: [] };
  return {
    calls,
    from(table) {
      expect(table).toBe("email_log");
      return {
        insert(row) {
          calls.inserts.push(row);
          return {
            select: () => ({
              single: async () =>
                claimError
                  ? { data: null, error: claimError }
                  : { data: { id: "log-1" }, error: null },
            }),
          };
        },
        update(patch) {
          return {
            eq: async (col, val) => {
              calls.updates.push({ patch, col, val });
              return { error: null };
            },
          };
        },
        select() {
          const q = {
            in: () => q,
            gte: async () => ({ count: sentToday, error: countError }),
          };
          return q;
        },
      };
    },
  };
}

/** Resend fake: returns queued responses in order, then success. */
function fakeResend(...responses) {
  const sent = [];
  return {
    sent,
    emails: {
      send: async (payload) => {
        sent.push(payload);
        const next = responses.shift();
        if (next instanceof Error) throw next;
        return next ?? { data: { id: "re_123" }, error: null };
      },
    },
  };
}

const MSG = {
  to: "user@example.com",
  subject: "Hello",
  html: "<p>Hello</p>",
  kind: "welcome",
  userId: "user-1",
  dedupeKey: "welcome:user-1",
};

// ─── appUrl ──────────────────────────────────────────────────────────────────

describe("appUrl", () => {
  it("prefers APP_URL and strips trailing slashes", () => {
    process.env.APP_URL = "https://app.example.com//";
    process.env.URL = "https://netlify.example.com";
    expect(layout.appUrl()).toBe("https://app.example.com");
  });

  it("falls back to Netlify URL, then NEXT_PUBLIC_SITE_URL, then localhost", () => {
    process.env.NEXT_PUBLIC_SITE_URL = "https://site.example.com";
    expect(layout.appUrl()).toBe("https://site.example.com");
    process.env.URL = "https://netlify.example.com";
    expect(layout.appUrl()).toBe("https://netlify.example.com");
    delete process.env.URL;
    delete process.env.NEXT_PUBLIC_SITE_URL;
    expect(layout.appUrl()).toBe("http://localhost:8888");
  });
});

// ─── Layout ──────────────────────────────────────────────────────────────────

describe("email layout", () => {
  it("escapes HTML special characters", () => {
    expect(layout.esc(`<a href="x">'&'</a>`)).toBe(
      "&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;",
    );
    expect(layout.esc(null)).toBe("");
  });

  it("escapes the title and preheader but keeps trusted body HTML", () => {
    const html = layout.renderLayout({
      title: "<script>x</script>",
      preheader: "<b>pre</b>",
      bodyHtml: layout.paragraph("<strong>ok</strong>"),
    });
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("&lt;b&gt;pre&lt;/b&gt;");
    expect(html).toContain("<strong>ok</strong>");
  });

  it("links Terms and Privacy in every email footer", () => {
    const html = layout.renderLayout({ title: "t", bodyHtml: "" });
    expect(html).toMatch(/href="[^"]*\/terms"/);
    expect(html).toMatch(/href="[^"]*\/privacy"/);
  });

  it("escapes button hrefs and labels", () => {
    const html = layout.button(`https://x.com/?a=1&b="2"`, "<Go>");
    expect(html).toContain(`href="https://x.com/?a=1&amp;b=&quot;2&quot;"`);
    expect(html).toContain("&lt;Go&gt;");
  });
});

// ─── Budget ──────────────────────────────────────────────────────────────────

describe("daily budget", () => {
  it("never holds back normal-priority mail", () => {
    expect(email.shouldSkipForBudget({ priority: "normal", sentToday: 500, budget: 100 })).toBe(false);
  });

  it("holds back low-priority mail inside the reserve", () => {
    const budget = 100;
    const edge = budget - email.LOW_PRIORITY_RESERVE;
    expect(email.shouldSkipForBudget({ priority: "low", sentToday: edge - 1, budget })).toBe(false);
    expect(email.shouldSkipForBudget({ priority: "low", sentToday: edge, budget })).toBe(true);
  });

  it("always holds back low-priority mail when the budget is below the reserve", () => {
    expect(email.shouldSkipForBudget({ priority: "low", sentToday: 0, budget: 10 })).toBe(true);
  });

  it("reads EMAIL_DAILY_BUDGET with a safe default", () => {
    expect(email.dailyBudget()).toBe(100);
    process.env.EMAIL_DAILY_BUDGET = "250";
    expect(email.dailyBudget()).toBe(250);
    process.env.EMAIL_DAILY_BUDGET = "abc";
    expect(email.dailyBudget()).toBe(100);
    process.env.EMAIL_DAILY_BUDGET = "-5";
    expect(email.dailyBudget()).toBe(100);
  });

  it("computes the UTC day start", () => {
    // 23:59 in New York on the 24th is already the 25th in UTC.
    expect(email.utcDayStartIso(new Date("2026-11-24T23:59:00-05:00"))).toBe(
      "2026-11-25T00:00:00.000Z",
    );
  });
});

// ─── Signed tokens ───────────────────────────────────────────────────────────

describe("signToken / verifyToken", () => {
  it("round-trips data for the same purpose", () => {
    const token = email.signToken("unsubscribe", { userId: "u1" }, 3600);
    expect(email.verifyToken(token, "unsubscribe")).toEqual({ userId: "u1" });
  });

  it("rejects a token signed for another purpose", () => {
    const token = email.signToken("unsubscribe", { userId: "u1" }, 3600);
    expect(email.verifyToken(token, "something-else")).toBeNull();
  });

  it("rejects tampered payloads and signatures", () => {
    const token = email.signToken("unsubscribe", { userId: "u1" }, 3600);
    const [body, sig] = token.split(".");
    const forgedBody = Buffer.from(
      JSON.stringify({ p: "unsubscribe", d: { userId: "u2" }, exp: 9999999999 }),
    ).toString("base64url");
    expect(email.verifyToken(`${forgedBody}.${sig}`, "unsubscribe")).toBeNull();
    // Swap the last character for a different one (a fixed "A" is a no-op 1 time in 64).
    const swapped = sig.endsWith("A") ? "B" : "A";
    expect(email.verifyToken(`${body}.${sig.slice(0, -1)}${swapped}`, "unsubscribe")).toBeNull();
  });

  it("rejects tokens signed with a different secret", () => {
    const token = email.signToken("unsubscribe", { userId: "u1" }, 3600);
    process.env.EMAIL_TOKEN_SECRET = "another-secret-".padEnd(40, "y");
    expect(email.verifyToken(token, "unsubscribe")).toBeNull();
  });

  it("rejects expired tokens", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    const token = email.signToken("unsubscribe", { userId: "u1" }, 60);
    vi.setSystemTime(new Date("2026-01-01T00:02:00Z"));
    expect(email.verifyToken(token, "unsubscribe")).toBeNull();
  });

  it("rejects malformed input", () => {
    for (const bad of [undefined, null, 42, "", "abc", "a.b.c", ".sig", "body."]) {
      expect(email.verifyToken(bad, "unsubscribe")).toBeNull();
    }
  });

  it("refuses to sign without a strong secret", () => {
    process.env.EMAIL_TOKEN_SECRET = "short";
    expect(() => email.signToken("unsubscribe", {}, 60)).toThrow(/EMAIL_TOKEN_SECRET/);
  });
});

// ─── Random tokens ───────────────────────────────────────────────────────────

describe("generateToken / hashToken / tokensMatch", () => {
  it("generates unique URL-safe tokens", () => {
    const a = email.generateToken();
    const b = email.generateToken();
    expect(a).not.toBe(b);
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it("matches only the original token", () => {
    const token = email.generateToken();
    const stored = email.hashToken(token);
    expect(stored).toMatch(/^[0-9a-f]{64}$/);
    expect(email.tokensMatch(token, stored)).toBe(true);
    expect(email.tokensMatch(email.generateToken(), stored)).toBe(false);
    expect(email.tokensMatch(token, null)).toBe(false);
    expect(email.tokensMatch("", stored)).toBe(false);
    expect(email.tokensMatch(token, "not-hex")).toBe(false);
  });
});

describe("maskEmail", () => {
  it("hides most of the local part", () => {
    expect(email.maskEmail("jane.doe@example.com")).toBe("ja***@example.com");
  });
});

// ─── sendEmail ───────────────────────────────────────────────────────────────

describe("sendEmail", () => {
  it("claims the dedupe key, sends, and marks the log row sent", async () => {
    const supabase = fakeSupabase();
    const resend = fakeResend();

    const res = await email.sendEmail(MSG, { supabase, resend });

    expect(res).toEqual({ status: "sent", id: "re_123" });
    expect(supabase.calls.inserts[0]).toMatchObject({
      user_id: "user-1", kind: "welcome", to_email: "user@example.com",
      dedupe_key: "welcome:user-1", status: "pending",
    });
    expect(resend.sent).toHaveLength(1);
    expect(resend.sent[0]).toMatchObject({
      to: ["user@example.com"],
      subject: "Hello",
      from: "SupplyPulse <onboarding@resend.dev>",
    });
    expect(supabase.calls.updates).toEqual([
      { patch: { status: "sent", resend_id: "re_123" }, col: "id", val: "log-1" },
    ]);
  });

  it("uses EMAIL_FROM, then an explicit from", async () => {
    process.env.EMAIL_FROM = "SupplyPulse <no-reply@mail.example.com>";
    const resend = fakeResend();
    await email.sendEmail(MSG, { supabase: fakeSupabase(), resend });
    await email.sendEmail({ ...MSG, from: "Alerts <alerts@mail.example.com>" }, { supabase: fakeSupabase(), resend });
    expect(resend.sent[0].from).toBe("SupplyPulse <no-reply@mail.example.com>");
    expect(resend.sent[1].from).toBe("Alerts <alerts@mail.example.com>");
  });

  it("does not send when the dedupe key was already used", async () => {
    const supabase = fakeSupabase({ claimError: { code: "23505", message: "duplicate" } });
    const resend = fakeResend();

    const res = await email.sendEmail(MSG, { supabase, resend });

    expect(res).toEqual({ status: "duplicate" });
    expect(resend.sent).toHaveLength(0);
  });

  it("marks the row failed when Resend returns an error", async () => {
    const supabase = fakeSupabase();
    const resend = fakeResend({
      data: null,
      error: { name: "validation_error", message: "You can only send testing emails to your own address" },
    });

    const res = await email.sendEmail(MSG, { supabase, resend });

    expect(res.status).toBe("failed");
    expect(res.error).toMatch(/testing emails/);
    expect(supabase.calls.updates[0].patch).toMatchObject({ status: "failed" });
  });

  it("marks the row failed when Resend throws", async () => {
    const supabase = fakeSupabase();
    const resend = fakeResend(new Error("network down"));

    const res = await email.sendEmail(MSG, { supabase, resend });

    expect(res).toEqual({ status: "failed", error: "network down" });
    expect(supabase.calls.updates[0].patch).toMatchObject({ status: "failed", error: "network down" });
  });

  it("retries once when rate limited", async () => {
    const resend = fakeResend({ data: null, error: { name: "rate_limit_exceeded", message: "Too many requests" } });

    const res = await email.sendEmail(MSG, { supabase: fakeSupabase(), resend, retryDelayMs: 0 });

    expect(res.status).toBe("sent");
    expect(resend.sent).toHaveLength(2);
  });

  it("gives up after one rate-limit retry", async () => {
    const limited = { data: null, error: { name: "rate_limit_exceeded", message: "Too many requests" } };
    const resend = fakeResend(limited, limited, limited);

    const res = await email.sendEmail(MSG, { supabase: fakeSupabase(), resend, retryDelayMs: 0 });

    expect(res.status).toBe("failed");
    expect(resend.sent).toHaveLength(2);
  });

  it("still sends when the log insert fails for another reason", async () => {
    const supabase = fakeSupabase({ claimError: { code: "XX000", message: "db down" } });
    const resend = fakeResend();

    const res = await email.sendEmail(MSG, { supabase, resend });

    expect(res.status).toBe("sent");
    expect(supabase.calls.updates).toHaveLength(0); // no row to update
  });

  it("skips low-priority mail near the daily budget", async () => {
    const supabase = fakeSupabase({ sentToday: 70 });
    const resend = fakeResend();

    const res = await email.sendEmail({ ...MSG, kind: "digest", priority: "low" }, { supabase, resend });

    expect(res).toEqual({ status: "skipped", reason: "daily_budget" });
    expect(resend.sent).toHaveLength(0);
    expect(supabase.calls.inserts[0]).toMatchObject({ status: "skipped", kind: "digest" });
    expect(supabase.calls.inserts[0].dedupe_key).toBeUndefined(); // never blocks a later retry
  });

  it("sends low-priority mail under the budget", async () => {
    const resend = fakeResend();
    const res = await email.sendEmail(
      { ...MSG, kind: "digest", priority: "low" },
      { supabase: fakeSupabase({ sentToday: 10 }), resend },
    );
    expect(res.status).toBe("sent");
  });

  it("skips low-priority mail when the budget count fails", async () => {
    const resend = fakeResend();
    const res = await email.sendEmail(
      { ...MSG, kind: "digest", priority: "low" },
      { supabase: fakeSupabase({ countError: { message: "timeout" } }), resend },
    );
    expect(res).toEqual({ status: "skipped", reason: "daily_budget" });
    expect(resend.sent).toHaveLength(0);
  });

  it("skips when RESEND_API_KEY is not configured", async () => {
    const res = await email.sendEmail(MSG);
    expect(res).toEqual({ status: "skipped", reason: "no_api_key" });
  });

  it("rejects bad input without sending", async () => {
    const resend = fakeResend();
    const deps = { supabase: fakeSupabase(), resend };

    expect((await email.sendEmail({ ...MSG, kind: "newsletter" }, deps)).status).toBe("failed");
    expect((await email.sendEmail({ ...MSG, to: "not-an-email" }, deps)).status).toBe("failed");
    expect((await email.sendEmail({ ...MSG, html: "" }, deps)).status).toBe("failed");
    expect(resend.sent).toHaveLength(0);
  });
});