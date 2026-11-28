import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const templates = require("../netlify/functions/lib/email-templates");
const recipients = require("../netlify/functions/alert-recipients");
const verify = require("../netlify/functions/alert-recipient-verify");
const welcome = require("../netlify/functions/send-welcome");

let savedAppUrl;
beforeEach(() => {
  savedAppUrl = process.env.APP_URL;
  process.env.APP_URL = "https://app.example.com";
});
afterEach(() => {
  if (savedAppUrl === undefined) delete process.env.APP_URL;
  else process.env.APP_URL = savedAppUrl;
});

const MIN = 60 * 1000;
const DAY = 24 * 60 * MIN;

// ─── Templates ───────────────────────────────────────────────────────────────

describe("recipientVerifyEmail", () => {
  it("escapes the owner's address and includes the link in html and text", () => {
    const url = "https://app.example.com/api/alert-recipient-verify?id=1&token=abc";
    const { subject, html, text } = templates.recipientVerifyEmail({
      ownerEmail: "<b>owner</b>@example.com",
      verifyUrl: url,
    });
    expect(subject).toMatch(/alerts/i);
    expect(html).not.toContain("<b>owner</b>");
    expect(html).toContain("&lt;b&gt;owner&lt;/b&gt;@example.com");
    expect(html).toContain("id=1&amp;token=abc");
    expect(text).toContain(url);
  });
});

describe("welcomeEmail", () => {
  it("links to adding a first supplier on the app URL", () => {
    const { html, text } = templates.welcomeEmail();
    expect(html).toContain("https://app.example.com/suppliers/new");
    expect(text).toContain("https://app.example.com/suppliers/new");
  });
});

describe("planChangeDirection", () => {
  it("ranks starter < pro < enterprise", () => {
    expect(templates.planChangeDirection("starter", "pro")).toBe("upgrade");
    expect(templates.planChangeDirection("pro", "enterprise")).toBe("upgrade");
    expect(templates.planChangeDirection("enterprise", "starter")).toBe("downgrade");
    expect(templates.planChangeDirection("pro", "pro")).toBeNull();
  });

  it("treats unknown tiers as starter", () => {
    expect(templates.planChangeDirection(undefined, "starter")).toBeNull();
    expect(templates.planChangeDirection("weird", "pro")).toBe("upgrade");
  });
});

describe("planChangedEmail", () => {
  it("announces an upgrade with display names", () => {
    const { subject, text, html } = templates.planChangedEmail({
      fromTier: "starter", toTier: "pro", supplierCount: 2, newLimit: 25,
    });
    expect(subject).toBe("You're now on SupplyPulse Teams");
    expect(text).toContain("from Free to Teams");
    expect(html).toContain("/dashboard");
  });

  it("warns when a downgrade leaves the user over the supplier limit", () => {
    const { subject, text } = templates.planChangedEmail({
      fromTier: "pro", toTier: "starter", supplierCount: 10, newLimit: 3,
    });
    expect(subject).toBe("Your SupplyPulse plan changed to Free");
    expect(text).toMatch(/watching 10 suppliers, over the new limit/);
  });

  it("does not warn when under the limit, and handles unlimited", () => {
    const under = templates.planChangedEmail({
      fromTier: "enterprise", toTier: "pro", supplierCount: 5, newLimit: 25,
    });
    expect(under.text).not.toMatch(/over the new limit/);

    const unlimited = templates.planChangedEmail({
      fromTier: "pro", toTier: "enterprise", supplierCount: 100, newLimit: Infinity,
    });
    expect(unlimited.text).toContain("allows unlimited suppliers");
    expect(unlimited.text).not.toMatch(/over the new limit/);
  });

  it("uses cancellation wording when the subscription ended", () => {
    const { subject, text } = templates.planChangedEmail({
      fromTier: "pro", toTier: "starter", supplierCount: 1, newLimit: 3, canceled: true,
    });
    expect(subject).toBe("Your SupplyPulse subscription has ended");
    expect(text).toContain("Your Teams subscription has ended");
  });
});

describe("accountDeletedEmail", () => {
  it("mentions the canceled subscription only when there was one", () => {
    expect(templates.accountDeletedEmail({ subscriptionCanceled: true }).text)
      .toContain("won't be charged again");
    expect(templates.accountDeletedEmail({ subscriptionCanceled: false }).text)
      .not.toContain("charged");
  });
});

// ─── Recipient verification helpers ──────────────────────────────────────────

describe("recipient verification timing", () => {
  const now = Date.parse("2026-11-28T12:00:00Z");

  it("allows a resend only after the 10-minute cooldown", () => {
    expect(recipients.canResendVerification(null, now)).toBe(true);
    expect(recipients.canResendVerification(new Date(now - 5 * MIN).toISOString(), now)).toBe(false);
    expect(recipients.canResendVerification(new Date(now - 10 * MIN).toISOString(), now)).toBe(true);
  });

  it("expires links after 7 days", () => {
    expect(recipients.isVerificationExpired(null, now)).toBe(true);
    expect(recipients.isVerificationExpired(new Date(now - 6 * DAY).toISOString(), now)).toBe(false);
    expect(recipients.isVerificationExpired(new Date(now - 8 * DAY).toISOString(), now)).toBe(true);
  });

  it("builds the verification link on the app URL", () => {
    expect(recipients.verifyLink("abc-123", "tok_en-1")).toBe(
      "https://app.example.com/api/alert-recipient-verify?id=abc-123&token=tok_en-1",
    );
  });
});

describe("alert-recipient-verify handler", () => {
  it("rejects other methods", async () => {
    const res = await verify.handler({ httpMethod: "PUT" });
    expect(res.statusCode).toBe(405);
  });

  it("shows the invalid-link page for malformed ids without touching the database", async () => {
    const res = await verify.handler({
      httpMethod: "GET",
      queryStringParameters: { id: "not-a-uuid", token: "x" },
    });
    expect(res.statusCode).toBe(400);
    expect(res.headers["Content-Type"]).toMatch(/text\/html/);
    expect(res.headers["Referrer-Policy"]).toBe("no-referrer");
    expect(res.body).toContain("Link invalid or expired");
  });

  it("treats a missing token as invalid", async () => {
    const res = await verify.handler({
      httpMethod: "POST",
      body: "id=7d1f0c7e-1b2a-4c3d-9e8f-0a1b2c3d4e5f",
    });
    expect(res.statusCode).toBe(400);
  });
});

// ─── Welcome eligibility ─────────────────────────────────────────────────────

describe("isWelcomeEligible", () => {
  const now = Date.parse("2026-11-28T12:00:00Z");
  const base = {
    email: "new@example.com",
    email_confirmed_at: "2026-11-28T11:59:00Z",
    created_at: "2026-11-28T11:00:00Z",
  };

  it("accepts a freshly confirmed signup", () => {
    expect(welcome.isWelcomeEligible(base, now)).toBe(true);
  });

  it("rejects unconfirmed users", () => {
    expect(welcome.isWelcomeEligible({ ...base, email_confirmed_at: null }, now)).toBe(false);
  });

  it("rejects accounts older than 7 days", () => {
    expect(
      welcome.isWelcomeEligible({ ...base, created_at: new Date(now - 8 * DAY).toISOString() }, now),
    ).toBe(false);
  });

  it("rejects missing users", () => {
    expect(welcome.isWelcomeEligible(null, now)).toBe(false);
  });
});
