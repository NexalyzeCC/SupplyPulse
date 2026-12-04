/**
 * Row-level security isolation tests (migrations 0008, 0009, 0011–0017).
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
    ids.alertA = await seed("alert_log", { supplier_id: ids.supA, score_id: ids.scoreA, score: 70 });

    asA = await clientFor(a.email);
  }, 30_000);

  afterAll(async () => {
    if (!admin) return;
    // scan_jobs no longer cascade from suppliers (0009).
    await admin.from("scan_jobs").delete().in("user_id", [ids.userA, ids.userB].filter(Boolean));
    await admin.from("suppliers").delete().in("id", [ids.supA, ids.supB, ids.supC, ids.supD, ids.supE].filter(Boolean));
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
    // email_log keeps table-level SELECT but has no RLS policy → empty.
    const log = await asA.from("email_log").select("*");
    expect(log.data ?? []).toEqual([]);
    // rate_limits has no grant for authenticated at all → permission error.
    const limits = await asA.from("rate_limits").select("*");
    expect(limits.error).toBeTruthy();
  });

  it("gives logged-out visitors no table access", async () => {
    for (const table of ["suppliers", "supplier_scores", "alert_recipients", "user_subscriptions", "scan_jobs"]) {
      // 0008 revoked every grant from anon, so this must be a permission
      // error — an empty result could hide a leaky policy.
      const { data, error } = await anon.from(table).select("*");
      expect(error, `anon read on ${table}`).toBeTruthy();
      expect(data ?? []).toEqual([]);
    }
  });

  // ── Writes (all must go through the functions) ──────────────────────────

  /**
   * The attempt must fail or affect nothing, AND `verify` (run with the
   * service role) must confirm the data is unchanged — an "empty" response
   * alone would pass for a write that succeeded but wasn't returned.
   */
  async function expectDenied(promise, verify) {
    const { error, data } = await promise;
    if (!error) expect(data ?? []).toEqual([]);
    await verify();
  }

  const count = async (table, col, value, extra = (q) => q) => {
    const { count: n, error } = await extra(
      admin.from(table).select("*", { count: "exact", head: true }).eq(col, value),
    );
    if (error) throw error;
    return n ?? 0;
  };

  it("blocks inserting suppliers directly (tier-limit bypass)", async () => {
    await expectDenied(
      asA.from("suppliers").insert({ user_id: ids.userA, name: "Sneaky" }).select(),
      async () => expect(await count("suppliers", "name", "Sneaky")).toBe(0),
    );
  });

  it("blocks updating or deleting own suppliers directly", async () => {
    const unchanged = async () => {
      const { data } = await admin.from("suppliers").select("name").eq("id", ids.supA).single();
      expect(data?.name).toBe("A Corp");
    };
    await expectDenied(asA.from("suppliers").update({ name: "x" }).eq("id", ids.supA).select(), unchanged);
    await expectDenied(asA.from("suppliers").delete().eq("id", ids.supA).select(), unchanged);
  });

  it("blocks self-verified alert recipients", async () => {
    await expectDenied(
      asA.from("alert_recipients").insert({
        user_id: ids.userA, channel: "email", destination: "victim@example.com",
        verified_at: new Date().toISOString(),
      }).select(),
      async () => expect(await count("alert_recipients", "destination", "victim@example.com")).toBe(0),
    );
  });

  it("blocks tampering with scores and alerts", async () => {
    const scoresA = await count("supplier_scores", "supplier_id", ids.supA);
    const scoreUnchanged = async () => {
      const { data } = await admin.from("supplier_scores").select("score").eq("id", ids.scoreA).single();
      expect(data?.score).toBe(70);
      expect(await count("supplier_scores", "supplier_id", ids.supA)).toBe(scoresA);
    };
    await expectDenied(asA.from("supplier_scores").update({ score: 100 }).eq("id", ids.scoreA).select(), scoreUnchanged);
    await expectDenied(asA.from("supplier_scores").insert({ supplier_id: ids.supA, score: 100 }).select(), scoreUnchanged);
    await expectDenied(
      asA.from("alert_log").delete().eq("id", ids.alertA).select(),
      async () => expect(await count("alert_log", "id", ids.alertA)).toBe(1),
    );
  });

  it("blocks tampering with preferences, profile and subscription", async () => {
    await expectDenied(
      asA.from("email_preferences").upsert({ user_id: ids.userA, digest: "daily" }).select(),
      async () => expect(await count("email_preferences", "user_id", ids.userA, (q) => q.eq("digest", "daily"))).toBe(0),
    );
    const stillStarter = async (table, col) => {
      const { data } = await admin.from(table).select("tier").eq(col, ids.userA).maybeSingle();
      expect(data?.tier ?? "starter").toBe("starter");
    };
    await expectDenied(
      asA.from("user_profiles").update({ tier: "enterprise" }).eq("id", ids.userA).select(),
      () => stillStarter("user_profiles", "id"),
    );
    await expectDenied(
      asA.from("user_subscriptions").update({ tier: "enterprise" }).eq("user_id", ids.userA).select(),
      () => stillStarter("user_subscriptions", "user_id"),
    );
  });

  it("blocks enqueuing scans directly (cost-cap bypass)", async () => {
    await expectDenied(
      asA.from("scan_jobs").insert({ supplier_id: ids.supA, user_id: ids.userA, source: "scheduled" }).select(),
      async () => expect(await count("scan_jobs", "user_id", ids.userA)).toBe(0),
    );
  });

  it("blocks calling internal functions", async () => {
    const claim = await asA.rpc("claim_scan_job");
    expect(claim.error).toBeTruthy();
    const limit = await asA.rpc("hit_rate_limit", { p_key: "x", p_window_seconds: 60, p_max: 1 });
    expect(limit.error).toBeTruthy();
    const enqueue = await asA.rpc("enqueue_scan_jobs", {
      p_jobs: [{ supplier_id: ids.supA, user_id: ids.userA, mode: "full" }],
    });
    expect(enqueue.error).toBeTruthy();
  });

  // ── 0009: scan job history and timestamps ───────────────────────────────

  it("enqueue_scan_jobs skips suppliers that already have a live job", async () => {
    const jobs = [{ supplier_id: ids.supB, user_id: ids.userB, mode: "light" }];
    const first = await admin.rpc("enqueue_scan_jobs", { p_jobs: jobs });
    expect(first.error).toBeNull();
    expect(first.data).toBe(1);
    const second = await admin.rpc("enqueue_scan_jobs", { p_jobs: jobs });
    expect(second.data).toBe(0);
    const { data } = await admin.from("scan_jobs").select("source, mode").eq("supplier_id", ids.supB).single();
    expect(data).toEqual({ source: "scheduled", mode: "light" });
  });

  it("keeps job history (canceled) when a supplier is deleted", async () => {
    ids.supC = await seed("suppliers", { user_id: ids.userA, name: "C Corp" });
    const jobId = await seed("scan_jobs", { supplier_id: ids.supC, user_id: ids.userA, source: "manual" });

    const del = await admin.from("suppliers").delete().eq("id", ids.supC);
    expect(del.error).toBeNull();

    const { data } = await admin.from("scan_jobs").select("supplier_id, status").eq("id", jobId).single();
    expect(data).toEqual({ supplier_id: null, status: "canceled" });
    // The manual-scan cap counts by user_id, so the deleted supplier's job still counts.
    expect(await count("scan_jobs", "user_id", ids.userA, (q) => q.eq("source", "manual"))).toBe(1);
  });

  // ── 0011: signup triggers ───────────────────────────────────────────────

  it("gives every new account a profile and an active Free subscription", async () => {
    const { data: sub } = await admin
      .from("user_subscriptions").select("tier, status").eq("user_id", ids.userA).single();
    expect(sub).toEqual({ tier: "starter", status: "active" });
    expect(await count("user_profiles", "id", ids.userA)).toBe(1);
  });

  it("stamps last_scored_at when a score is written", async () => {
    await seed("supplier_scores", { supplier_id: ids.supA, score: 65 });
    const { data } = await admin.from("suppliers").select("last_scored_at, last_checked_at").eq("id", ids.supA).single();
    expect(data.last_scored_at).toBeTruthy();
    expect(data.last_checked_at).toBeTruthy();
  });

  // ── 0012: partner access grants and import scans ────────────────────────

  it("blocks users from granting themselves partner access", async () => {
    await expectDenied(
      asA.from("user_subscriptions")
        .update({ grant_tier: "enterprise", grant_until: "2099-01-01", grant_kind: "partner" })
        .eq("user_id", ids.userA).select(),
      async () => {
        const { data } = await admin.from("user_subscriptions").select("grant_tier").eq("user_id", ids.userA).single();
        expect(data.grant_tier).toBeNull();
      },
    );
  });

  it("lets users read their own grant but not anyone else's", async () => {
    const set = await admin.from("user_subscriptions")
      .update({ grant_tier: "pro", grant_until: "2099-01-01", grant_kind: "partner" })
      .eq("user_id", ids.userB);
    expect(set.error).toBeNull();
    const { data } = await asA.from("user_subscriptions").select("user_id, grant_tier");
    expect(data.map((r) => r.user_id)).toEqual([ids.userA]);
    await admin.from("user_subscriptions")
      .update({ grant_tier: null, grant_until: null, grant_kind: null }).eq("user_id", ids.userB);
  });

  it("rejects incomplete or unknown grants even for the service role", async () => {
    const partial = await admin.from("user_subscriptions")
      .update({ grant_tier: "pro" }).eq("user_id", ids.userA);
    expect(partial.error).toBeTruthy();
    const badTier = await admin.from("user_subscriptions")
      .update({ grant_tier: "starter", grant_until: "2099-01-01", grant_kind: "partner" }).eq("user_id", ids.userA);
    expect(badTier.error).toBeTruthy();
  });

  it("enqueue_scan_jobs accepts source 'import' and never 'manual'", async () => {
    ids.supD = await seed("suppliers", { user_id: ids.userA, name: "D Corp" });
    ids.supE = await seed("suppliers", { user_id: ids.userA, name: "E Corp" });
    const res = await admin.rpc("enqueue_scan_jobs", {
      p_jobs: [
        { supplier_id: ids.supD, user_id: ids.userA, mode: "full", source: "import" },
        { supplier_id: ids.supE, user_id: ids.userA, mode: "full", source: "manual" },
      ],
    });
    expect(res.error).toBeNull();
    expect(res.data).toBe(2);
    const { data } = await admin.from("scan_jobs").select("supplier_id, source").in("supplier_id", [ids.supD, ids.supE]);
    const bySupplier = Object.fromEntries(data.map((r) => [r.supplier_id, r.source]));
    expect(bySupplier[ids.supD]).toBe("import");
    expect(bySupplier[ids.supE]).toBe("scheduled");
  });

  // ── 0013–0017: risk categories, coverage, screening, action log, reports ──

  it("accepts the new risk categories and rejects unknown ones (0013)", async () => {
    const ok = await admin.from("supplier_signals").insert({
      score_id: ids.scoreA, supplier_id: ids.supA, type: "forced_labour", severity: "high", summary: "a",
      source_url: "https://news.example.org/1",
    });
    expect(ok.error).toBeNull();
    const bad = await admin.from("supplier_signals").insert({
      score_id: ids.scoreA, supplier_id: ids.supA, type: "bogus", severity: "low", summary: "a",
    });
    expect(bad.error).toBeTruthy();
  });

  it("supplier_coverage returns only the caller's suppliers (0014)", async () => {
    const { data, error } = await asA.rpc("supplier_coverage", { p_days: 90 });
    expect(error).toBeNull();
    // Earlier tests add more suppliers for A, so compare with all of A's.
    const own = await admin.from("suppliers").select("id").eq("user_id", ids.userA);
    expect(own.error).toBeNull();
    const got = new Set(data.map((r) => r.supplier_id));
    expect(got).toEqual(new Set(own.data.map((r) => r.id)));
    expect(got.has(ids.supA)).toBe(true);
    expect(got.has(ids.supB)).toBe(false);
    const anonRes = await anon.rpc("supplier_coverage", { p_days: 90 });
    expect(anonRes.error).toBeTruthy();
  });

  it.each(["watchlist_lists", "watchlist_entries", "screening_matches", "supplier_actions", "monthly_reports"])(
    "keeps %s service-only (0015–0017)",
    async (table) => {
      const { error } = await asA.from(table).select("*").limit(1);
      expect(error, `authenticated read on ${table}`).toBeTruthy();
      const anonRes = await anon.from(table).select("*").limit(1);
      expect(anonRes.error, `anon read on ${table}`).toBeTruthy();
    },
  );

  it("makes the action log append-only, even for the service role (0016)", async () => {
    const id = await seed("supplier_actions", {
      user_id: ids.userA, supplier_id: ids.supA, supplier_name: "A Corp",
      subject_type: "supplier", action: "reviewed", actor_name: "Tester",
    });
    const upd = await admin.from("supplier_actions").update({ note: "changed" }).eq("id", id);
    expect(upd.error).toBeTruthy();
    const del = await admin.from("supplier_actions").delete().eq("id", id);
    expect(del.error).toBeTruthy();
    const { data } = await admin.from("supplier_actions").select("note").eq("id", id).single();
    expect(data.note).toBeNull();
  });

  it("keeps action history when the supplier is deleted (0016)", async () => {
    const supF = await seed("suppliers", { user_id: ids.userA, name: "F Corp" });
    const id = await seed("supplier_actions", {
      user_id: ids.userA, supplier_id: supF, supplier_name: "F Corp",
      subject_type: "supplier", action: "no_action", actor_name: "Tester",
    });
    const del = await admin.from("suppliers").delete().eq("id", supF);
    expect(del.error).toBeNull();
    const { data } = await admin.from("supplier_actions").select("supplier_id, supplier_name").eq("id", id).single();
    expect(data).toEqual({ supplier_id: null, supplier_name: "F Corp" });
  });

  it("stores one report per user and month, on the 1st only (0017)", async () => {
    const first = await admin.from("monthly_reports").insert({ user_id: ids.userA, month: "2026-11-01", data: {} });
    expect(first.error).toBeNull();
    const dup = await admin.from("monthly_reports").insert({ user_id: ids.userA, month: "2026-11-01", data: {} });
    expect(dup.error?.code).toBe("23505");
    const midMonth = await admin.from("monthly_reports").insert({ user_id: ids.userA, month: "2026-11-15", data: {} });
    expect(midMonth.error).toBeTruthy();
  });

  it("allows the new email kinds and the monthly report preference (0017)", async () => {
    const { data, error } = await admin
      .from("email_log")
      .insert([
        { user_id: ids.userA, kind: "monthly_report", to_email: "a@example.com", status: "skipped" },
        { user_id: ids.userA, kind: "onboarding_reminder", to_email: "a@example.com", status: "skipped" },
      ])
      .select("id");
    expect(error).toBeNull();
    await admin.from("email_log").delete().in("id", data.map((r) => r.id));

    const pref = await admin
      .from("email_preferences")
      .upsert({ user_id: ids.userA, monthly_report: false }, { onConflict: "user_id" })
      .select("digest, monthly_report")
      .single();
    expect(pref.error).toBeNull();
    expect(pref.data).toEqual({ digest: "weekly", monthly_report: false });
  });

  it("rejects non-Slack webhook hosts even for the service role", async () => {
    const { error } = await admin
      .from("suppliers")
      .update({ slack_webhook: "https://evil.example.com/hook" })
      .eq("id", ids.supA);
    expect(error).toBeTruthy();
  });
});
