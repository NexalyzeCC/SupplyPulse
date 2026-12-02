/**
 * Row-level security isolation tests (migration 0008).
 *
 * Talks to a real Supabase stack, so it only runs when these are set:
 *   RLS_TEST_SUPABASE_URL, RLS_TEST_ANON_KEY, RLS_TEST_SERVICE_ROLE_KEY
 *
 * Locally:  npx supabase start   (repo root, Docker running)
 *           npx supabase status  → copy API URL, anon key, service_role key
 *           RLS_TEST_SUPABASE_URL=… RLS_TEST_ANON_KEY=… RLS_TEST_SERVICE_ROLE_KEY=… npm run test:rls
 * CI:       the "rls" job in .github/workflows/ci.yml does the same.
 *
 * Never point this at production: it creates and deletes users.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { createClient } = require("@supabase/supabase-js");

const URL_ = process.env.RLS_TEST_SUPABASE_URL;
const ANON = process.env.RLS_TEST_ANON_KEY;
const SERVICE = process.env.RLS_TEST_SERVICE_ROLE_KEY;
const enabled = Boolean(URL_ && ANON && SERVICE);

const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const PASSWORD = "Rls-test-password-123!"; // gitleaks:allow — throwaway local test users

describe.skipIf(!enabled)("RLS isolation", () => {
  let admin;
  let anon;
  let asA;
  const ids = {};

  async function makeUser(label) {
    const email = `rls-${label}-${Date.now()}@example.com`;
    const { data, error } = await admin.auth.admin.createUser({
      email, password: PASSWORD, email_confirm: true,
    });
    if (error) throw error;
    return { id: data.user.id, email };
  }

  async function clientFor(email) {
    const c = createClient(URL_, ANON, opts);
    const { error } = await c.auth.signInWithPassword({ email, password: PASSWORD });
    if (error) throw error;
    return c;
  }

  async function seed(table, row) {
    const { data, error } = await admin.from(table).insert(row).select("id").single();
    if (error) throw error;
    return data.id;
  }

  beforeAll(async () => {
    admin = createClient(URL_, SERVICE, opts);
    anon = createClient(URL_, ANON, opts);

    const a = await makeUser("a");
    const b = await makeUser("b");
    ids.userA = a.id;
    ids.userB = b.id;

    ids.supA = await seed("suppliers", { user_id: a.id, name: "A Corp" });
    ids.supB = await seed("suppliers", { user_id: b.id, name: "B Corp" });
    ids.scoreA = await seed("supplier_scores", { supplier_id: ids.supA, score: 70 });
    ids.scoreB = await seed("supplier_scores", { supplier_id: ids.supB, score: 30 });
    ids.signalB = await seed("supplier_signals", {
      score_id: ids.scoreB, supplier_id: ids.supB, type: "news", severity: "low", summary: "b",
    });
    ids.alertB = await seed("alert_log", { supplier_id: ids.supB, score_id: ids.scoreB, score: 30 });

    asA = await clientFor(a.email);
  }, 30_000);

  afterAll(async () => {
    if (!admin) return;
    await admin.from("suppliers").delete().in("id", [ids.supA, ids.supB].filter(Boolean));
    for (const id of [ids.userA, ids.userB].filter(Boolean)) {
      await admin.auth.admin.deleteUser(id);
    }
  });

  // ── Reads ────────────────────────────────────────────────────────────────

  it("lets a user read only their own suppliers", async () => {
    const { data, error } = await asA.from("suppliers").select("id");
    expect(error).toBeNull();
    expect(data.map((r) => r.id)).toEqual([ids.supA]);
  });

  it.each([
    ["supplier_scores", "supplier_id", () => ids.supB],
    ["supplier_signals", "score_id", () => ids.scoreB],
    ["alert_log", "supplier_id", () => ids.supB],
    ["alert_recipients", "user_id", () => ids.userB],
    ["user_subscriptions", "user_id", () => ids.userB],
    ["scan_jobs", "user_id", () => ids.userB],
  ])("hides another user's %s rows", async (table, col, value) => {
    const { data, error } = await asA.from(table).select("*").eq(col, value());
    expect(error).toBeNull();
    expect(data).toEqual([]);
  });

  it("hides service-only tables completely", async () => {
    for (const table of ["email_log", "rate_limits"]) {
      const { data } = await asA.from(table).select("*");
      expect(data ?? []).toEqual([]);
    }
  });

  it("gives logged-out visitors no table access", async () => {
    for (const table of ["suppliers", "supplier_scores", "alert_recipients", "user_subscriptions"]) {
      // Permission error (data null) or an empty result are both fine.
      const { data } = await anon.from(table).select("*");
      expect(data ?? []).toEqual([]);
    }
  });

  // ── Writes (all must go through the functions) ──────────────────────────

  async function expectDenied(promise) {
    const { error, data } = await promise;
    // Either a permission error, or nothing was written.
    if (!error) expect(data ?? []).toEqual([]);
    else expect(error).toBeTruthy();
  }

  it("blocks inserting suppliers directly (tier-limit bypass)", async () => {
    await expectDenied(asA.from("suppliers").insert({ user_id: ids.userA, name: "Sneaky" }).select());
  });

  it("blocks updating or deleting own suppliers directly", async () => {
    await expectDenied(asA.from("suppliers").update({ name: "x" }).eq("id", ids.supA).select());
    await expectDenied(asA.from("suppliers").delete().eq("id", ids.supA).select());
    const { data } = await admin.from("suppliers").select("name").eq("id", ids.supA).single();
    expect(data.name).toBe("A Corp");
  });

  it("blocks self-verified alert recipients", async () => {
    await expectDenied(
      asA.from("alert_recipients").insert({
        user_id: ids.userA, channel: "email", destination: "victim@example.com",
        verified_at: new Date().toISOString(),
      }).select(),
    );
  });

  it("blocks tampering with scores, alerts, preferences and profile", async () => {
    await expectDenied(asA.from("supplier_scores").update({ score: 100 }).eq("id", ids.scoreA).select());
    await expectDenied(asA.from("supplier_scores").insert({ supplier_id: ids.supA, score: 100 }).select());
    await expectDenied(asA.from("alert_log").delete().eq("supplier_id", ids.supA).select());
    await expectDenied(asA.from("email_preferences").upsert({ user_id: ids.userA, digest: "daily" }).select());
    await expectDenied(asA.from("user_profiles").update({ tier: "enterprise" }).eq("id", ids.userA).select());
    await expectDenied(asA.from("user_subscriptions").update({ tier: "enterprise" }).eq("user_id", ids.userA).select());
  });

  it("blocks calling internal functions", async () => {
    const claim = await asA.rpc("claim_scan_job");
    expect(claim.error).toBeTruthy();
    const limit = await asA.rpc("hit_rate_limit", { p_key: "x", p_window_seconds: 60, p_max: 1 });
    expect(limit.error).toBeTruthy();
  });

  it("rejects non-Slack webhook hosts even for the service role", async () => {
    const { error } = await admin
      .from("suppliers")
      .update({ slack_webhook: "https://evil.example.com/hook" })
      .eq("id", ids.supA);
    expect(error).toBeTruthy();
  });
});
