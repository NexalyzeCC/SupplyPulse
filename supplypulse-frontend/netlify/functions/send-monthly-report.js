/**
 * send-monthly-report — saves last month's due-diligence report for every
 * user with suppliers and emails them a link (build plan S6).
 *
 * Runs hourly on the 1st–3rd of each month. Each run stops after
 * TIME_BUDGET_MS and the next run resumes: a user is done once their
 * snapshot is saved (monthly_reports, unique per user and month) and their
 * email has gone out (dedupe key report:<userId>:<month>) or they turned the
 * report email off. The email is low priority, so it waits for the next run
 * rather than eat into the daily budget kept for alerts.
 *
 * Cron schedule lives here AND in netlify.toml — change both together.
 */

const { schedule } = require("@netlify/functions");
const { createClient } = require("@supabase/supabase-js");
const { sendEmail } = require("./lib/email");
const { monthlyReportEmail } = require("./lib/email-templates");
const { unsubscribeUrl, unsubscribeHeaders } = require("./lib/digest");
const { previousMonthKey, monthRange, generateReport, saveSnapshot, loadSnapshot } = require("./lib/report");
const { captureError } = require("./lib/sentry");

const TIME_BUDGET_MS = 20_000;
const SEND_GAP_MS = 600;
const PAGE = 1000;
const IN_CHUNK = 200;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function getServiceClient() {
  return createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });
}

/** Users with at least one supplier created before `end`. */
async function usersWithSuppliers(supabase, end) {
  const users = new Set();
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("suppliers")
      .select("id, user_id")
      .lt("created_at", end.toISOString())
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) throw error;
    for (const s of data ?? []) if (s.user_id) users.add(s.user_id);
    if (!data || data.length < PAGE) break;
  }
  return [...users].sort();
}

async function selectIn(supabase, table, columns, column, values, refine = (q) => q) {
  const rows = [];
  for (let i = 0; i < values.length; i += IN_CHUNK) {
    const { data, error } = await refine(
      supabase.from(table).select(columns).in(column, values.slice(i, i + IN_CHUNK)),
    );
    if (error) throw error;
    rows.push(...(data ?? []));
  }
  return rows;
}

/**
 * Pure: who still needs what this run.
 * @returns {Array<{ userId: string, save: boolean, email: boolean }>}
 */
function planRun({ userIds, saved, emailed, optedOut }) {
  const out = [];
  for (const userId of userIds) {
    const save = !saved.has(userId);
    const email = !optedOut.has(userId) && !emailed.has(userId);
    if (save || email) out.push({ userId, save, email });
  }
  return out;
}

async function emailReport(supabase, userId, report, dedupeKey) {
  const { data: userData, error } = await supabase.auth.admin.getUserById(userId);
  const user = userData?.user;
  if (error || !user?.email || !user.email_confirmed_at) return { status: "skipped", reason: "no_email" };

  const unsub = unsubscribeUrl(userId, "report");
  const { subject, html, text } = monthlyReportEmail({ report, unsubscribeUrl: unsub });
  return sendEmail({
    to: user.email,
    subject,
    html,
    text,
    headers: unsubscribeHeaders(unsub),
    kind: "monthly_report",
    userId,
    dedupeKey,
    priority: "low",
  });
}

const handler = async () => {
  const startedAt = Date.now();
  const now = new Date();
  const month = previousMonthKey(now);
  const { end } = monthRange(month);
  const supabase = getServiceClient();
  const tally = { month, users: 0, saved: 0, sent: 0, already: 0, skipped: 0, failed: 0, deferred: 0 };

  try {
    const userIds = await usersWithSuppliers(supabase, end);
    tally.users = userIds.length;
    if (userIds.length === 0) {
      console.log("[send-monthly-report]", JSON.stringify(tally));
      return { statusCode: 200 };
    }

    const keyFor = (id) => `report:${id}:${month}`;
    const [savedRows, emailRows, prefRows] = await Promise.all([
      selectIn(supabase, "monthly_reports", "user_id", "user_id", userIds, (q) => q.eq("month", `${month}-01`)),
      selectIn(supabase, "email_log", "dedupe_key", "dedupe_key", userIds.map(keyFor),
        (q) => q.in("status", ["pending", "sent"])),
      selectIn(supabase, "email_preferences", "user_id, monthly_report", "user_id", userIds),
    ]);
    const saved = new Set(savedRows.map((r) => r.user_id));
    const emailed = new Set(emailRows.map((r) => r.dedupe_key.split(":")[1]));
    const optedOut = new Set(prefRows.filter((r) => r.monthly_report === false).map((r) => r.user_id));
    const work = planRun({ userIds, saved, emailed, optedOut });
    tally.already = userIds.length - work.length;

    for (let i = 0; i < work.length; i++) {
      if (Date.now() - startedAt > TIME_BUDGET_MS) { tally.deferred = work.length - i; break; }
      const item = work[i];
      try {
        // The email describes the saved snapshot, so both always agree.
        let report = item.save ? null : await loadSnapshot(supabase, item.userId, month);
        if (!report) {
          report = await generateReport(supabase, item.userId, month, now);
          await saveSnapshot(supabase, item.userId, month, report);
          tally.saved++;
        }
        if (!item.email) continue;

        const res = await emailReport(supabase, item.userId, report, keyFor(item.userId));
        if (res.status === "sent") { tally.sent++; await sleep(SEND_GAP_MS); }
        else if (res.status === "duplicate") tally.already++;
        else if (res.status === "failed") tally.failed++;
        else {
          tally.skipped++;
          if (res.reason === "daily_budget") { tally.deferred = work.length - i - 1; break; }
        }
      } catch (err) {
        captureError(err, { fn: "send-monthly-report", userId: item.userId, month });
        tally.failed++;
      }
    }

    console.log("[send-monthly-report]", JSON.stringify({ ...tally, ms: Date.now() - startedAt }));
    return { statusCode: 200 };
  } catch (err) {
    captureError(err, { fn: "send-monthly-report", month });
    console.error("[send-monthly-report] failed:", err);
    return { statusCode: 500 };
  }
};

exports.handler = schedule("15 * 1-3 * *", handler);
exports.planRun = planRun;
