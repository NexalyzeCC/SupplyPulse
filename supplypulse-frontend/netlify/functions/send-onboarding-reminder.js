/**
 * send-onboarding-reminder — the day-3 setup reminder (build plan S6).
 *
 * Daily at 14:00 UTC. Users whose account is 3–5 days old, whose email is
 * confirmed and whose setup is unfinished (lib/onboarding.js) get one email
 * listing the steps left. The dedupe key onboarding3:<userId> means at most
 * one per user, ever; the time budget and that key let a later run resume.
 *
 * Cron schedule lives here AND in netlify.toml — change both together.
 */

const { schedule } = require("@netlify/functions");
const { createClient } = require("@supabase/supabase-js");
const { sendEmail } = require("./lib/email");
const { onboardingReminderEmail } = require("./lib/email-templates");
const { onboardingSteps, inReminderWindow, needsReminder } = require("./lib/onboarding");
const { captureError } = require("./lib/sentry");

const TIME_BUDGET_MS = 20_000;
const SEND_GAP_MS = 600;
const PER_PAGE = 1000;
const MAX_PAGES = 50;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function getServiceClient() {
  return createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });
}

/** Confirmed users in the reminder window. */
async function loadCandidates(supabase, now) {
  const out = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: PER_PAGE });
    if (error) throw error;
    const users = data?.users ?? [];
    for (const u of users) {
      if (u.email && u.email_confirmed_at && inReminderWindow(u.created_at, now)) {
        out.push({ id: u.id, email: u.email });
      }
    }
    if (users.length < PER_PAGE) break;
  }
  return out;
}

async function stepsFor(supabase, userId) {
  const [suppliers, scored, recipients, prefs] = await Promise.all([
    supabase.from("suppliers").select("id", { count: "exact", head: true }).eq("user_id", userId),
    supabase.from("suppliers").select("id", { count: "exact", head: true })
      .eq("user_id", userId).not("last_scored_at", "is", null),
    supabase.from("alert_recipients").select("id", { count: "exact", head: true })
      .eq("user_id", userId).eq("channel", "email").eq("enabled", true).not("verified_at", "is", null),
    supabase.from("email_preferences").select("user_id", { count: "exact", head: true }).eq("user_id", userId),
  ]);
  for (const r of [suppliers, scored, recipients, prefs]) if (r.error) throw r.error;
  return onboardingSteps({
    supplierCount: suppliers.count ?? 0,
    scoredCount: scored.count ?? 0,
    verifiedEmail: (recipients.count ?? 0) > 0,
    digestChosen: (prefs.count ?? 0) > 0,
  });
}

const handler = async () => {
  const startedAt = Date.now();
  const now = new Date();
  const supabase = getServiceClient();
  const tally = { candidates: 0, sent: 0, complete: 0, already: 0, skipped: 0, failed: 0, deferred: 0 };

  try {
    const candidates = await loadCandidates(supabase, now);
    tally.candidates = candidates.length;

    // Skip anyone already reminded (earlier run today or yesterday).
    const keys = candidates.map((c) => `onboarding3:${c.id}`);
    const done = new Set();
    for (let i = 0; i < keys.length; i += 200) {
      const { data, error } = await supabase
        .from("email_log")
        .select("dedupe_key")
        .in("dedupe_key", keys.slice(i, i + 200))
        .in("status", ["pending", "sent"]);
      if (error) throw error;
      for (const row of data ?? []) done.add(row.dedupe_key);
    }

    for (let i = 0; i < candidates.length; i++) {
      const user = candidates[i];
      const dedupeKey = `onboarding3:${user.id}`;
      if (done.has(dedupeKey)) { tally.already++; continue; }
      if (Date.now() - startedAt > TIME_BUDGET_MS) { tally.deferred = candidates.length - i; break; }

      try {
        const steps = await stepsFor(supabase, user.id);
        if (!needsReminder(steps)) { tally.complete++; continue; }
        const { subject, html, text } = onboardingReminderEmail({ steps });
        const res = await sendEmail({
          to: user.email, subject, html, text,
          kind: "onboarding_reminder", userId: user.id, dedupeKey, priority: "low",
        });
        if (res.status === "sent") { tally.sent++; await sleep(SEND_GAP_MS); }
        else if (res.status === "duplicate") tally.already++;
        else if (res.status === "failed") tally.failed++;
        else {
          tally.skipped++;
          if (res.reason === "daily_budget") { tally.deferred = candidates.length - i - 1; break; }
        }
      } catch (err) {
        captureError(err, { fn: "send-onboarding-reminder", userId: user.id });
        tally.failed++;
      }
    }

    console.log("[send-onboarding-reminder]", JSON.stringify({ ...tally, ms: Date.now() - startedAt }));
    return { statusCode: 200 };
  } catch (err) {
    captureError(err, { fn: "send-onboarding-reminder" });
    console.error("[send-onboarding-reminder] failed:", err);
    return { statusCode: 500 };
  }
};

exports.handler = schedule("0 14 * * *", handler);
