/**
 * send-digest — scheduled score digest emails.
 *
 * Runs at 09:00, 10:00 and 11:00 UTC (after the 06:00 scan batch).
 *   • daily  → every day (paid plans only; free plans fall back to weekly)
 *   • weekly → Mondays (default for everyone)
 *   • off    → never
 *
 * Scheduled functions have a short execution limit, so each run stops after
 * TIME_BUDGET_MS and the next hourly run picks up where it left off — the
 * dedupe key digest:<userId>:<date> guarantees one digest per user per day.
 * Digests are low priority: sendEmail skips them when the daily email budget
 * runs low, keeping room for alerts and auth mail.
 *
 * Cron schedule lives here AND in netlify.toml — change both together.
 */

const { schedule } = require("@netlify/functions");
const { createClient } = require("@supabase/supabase-js");
const { sendEmail } = require("./lib/email");
const { digestEmail } = require("./lib/email-templates");
const {
  digestFrequency,
  isDigestDue,
  periodStart,
  summarizeSuppliers,
  unsubscribeUrl,
  unsubscribeHeaders,
} = require("./lib/digest");
const { PLAN_COLUMNS, effectiveTier } = require("./lib/plan");
const { captureError } = require("./lib/sentry");

const TIME_BUDGET_MS = 20_000;       // stay well inside the scheduled-function limit
const SEND_GAP_MS = 600;             // Resend allows ~2 requests/second
const BASELINE_LOOKBACK_DAYS = 35;   // how far back to look for a "before" score
const PAGE = 1000;
const IN_CHUNK = 200;                // keep .in() lists to a sane URL length

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function getServiceClient() {
  return createClient(
    process.env.SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    { auth: { persistSession: false } },
  );
}

function chunk(arr, size) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

/** All suppliers, paginated past PostgREST's 1000-row default. */
async function loadSuppliers(supabase) {
  const all = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("suppliers")
      .select("id, name, user_id")
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) throw error;
    all.push(...(data ?? []));
    if (!data || data.length < PAGE) return all;
  }
}

/** Rows from `table` where `column` is in `ids`, fetched in chunks. */
async function loadIn(supabase, table, columns, column, ids) {
  const rows = [];
  for (const part of chunk(ids, IN_CHUNK)) {
    const { data, error } = await supabase.from(table).select(columns).in(column, part);
    if (error) throw error;
    rows.push(...(data ?? []));
  }
  return rows;
}

async function sendDigestForUser(supabase, { userId, suppliers, frequency, now, dedupeKey }) {
  const { data: userData, error: userErr } = await supabase.auth.admin.getUserById(userId);
  const user = userData?.user;
  if (userErr || !user?.email || !user.email_confirmed_at) return { status: "skipped", reason: "no_email" };

  const ids = suppliers.map((s) => s.id);
  const start = periodStart(frequency, now);
  const lookback = new Date(now.getTime() - BASELINE_LOOKBACK_DAYS * 24 * 60 * 60 * 1000);

  const { data: scores, error: scoresErr } = await supabase
    .from("supplier_scores")
    .select("supplier_id, score, direction, created_at")
    .in("supplier_id", ids)
    .gte("created_at", lookback.toISOString())
    .order("created_at", { ascending: false })
    .limit(2000);
  if (scoresErr) throw scoresErr;

  const rows = summarizeSuppliers(suppliers, scores ?? [], start);
  if (!rows.some((r) => r.score != null)) return { status: "skipped", reason: "no_scores" };

  const { count: alertsCount } = await supabase
    .from("alert_log")
    .select("id", { count: "exact", head: true })
    .in("supplier_id", ids)
    .gte("sent_at", start.toISOString());

  const unsubUrl = unsubscribeUrl(userId);
  const { subject, html, text } = digestEmail({
    frequency,
    rows,
    alertsCount: alertsCount ?? 0,
    unsubscribeUrl: unsubUrl,
  });

  return sendEmail({
    to: user.email,
    subject,
    html,
    text,
    headers: unsubscribeHeaders(unsubUrl),
    kind: "digest",
    userId,
    dedupeKey,
    priority: "low",
  });
}

const handler = async () => {
  const startedAt = Date.now();
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  const supabase = getServiceClient();
  const tally = { due: 0, sent: 0, already: 0, skipped: 0, failed: 0, deferred: 0 };

  try {
    // ── 1. Who has suppliers ────────────────────────────────────────────────
    const suppliers = await loadSuppliers(supabase);
    const byUser = new Map();
    for (const s of suppliers) {
      if (!s.user_id) continue;
      if (!byUser.has(s.user_id)) byUser.set(s.user_id, []);
      byUser.get(s.user_id).push(s);
    }
    const userIds = [...byUser.keys()];
    if (userIds.length === 0) {
      console.log("[send-digest] No suppliers — nothing to send");
      return { statusCode: 200 };
    }

    // ── 2. Who is due today ─────────────────────────────────────────────────
    const subs  = await loadIn(supabase, "user_subscriptions", `user_id, ${PLAN_COLUMNS}`, "user_id", userIds);
    const prefs = await loadIn(supabase, "email_preferences", "user_id, digest", "user_id", userIds);
    const subByUser  = new Map(subs.map((r) => [r.user_id, r]));
    const prefByUser = new Map(prefs.map((r) => [r.user_id, r.digest]));

    const due = [];
    for (const userId of userIds) {
      const frequency = digestFrequency(prefByUser.get(userId), effectiveTier(subByUser.get(userId), now));
      if (isDigestDue(frequency, now)) {
        due.push({ userId, frequency, dedupeKey: `digest:${userId}:${today}` });
      }
    }
    tally.due = due.length;

    // ── 3. Skip anyone an earlier run today already handled ─────────────────
    const doneKeys = new Set();
    for (const part of chunk(due.map((d) => d.dedupeKey), IN_CHUNK)) {
      const { data, error } = await supabase
        .from("email_log")
        .select("dedupe_key")
        .in("dedupe_key", part)
        .in("status", ["pending", "sent"]);
      if (error) throw error;
      for (const row of data ?? []) doneKeys.add(row.dedupe_key);
    }

    // ── 4. Send, within the time budget ─────────────────────────────────────
    for (let i = 0; i < due.length; i++) {
      const item = due[i];
      if (doneKeys.has(item.dedupeKey)) { tally.already++; continue; }

      if (Date.now() - startedAt > TIME_BUDGET_MS) {
        tally.deferred = due.length - i;
        break;
      }

      let res;
      try {
        res = await sendDigestForUser(supabase, {
          userId: item.userId,
          suppliers: byUser.get(item.userId),
          frequency: item.frequency,
          now,
          dedupeKey: item.dedupeKey,
        });
      } catch (err) {
        captureError(err, { fn: "send-digest", userId: item.userId });
        tally.failed++;
        continue;
      }

      if (res.status === "sent") tally.sent++;
      else if (res.status === "duplicate") tally.already++;
      else if (res.status === "failed") tally.failed++;
      else tally.skipped++;

      // Out of email budget for today — later runs and tomorrow will retry.
      if (res.status === "skipped" && res.reason === "daily_budget") {
        tally.deferred = due.length - i - 1;
        break;
      }
      if (res.status === "sent") await sleep(SEND_GAP_MS);
    }

    console.log("[send-digest]", JSON.stringify({ ...tally, ms: Date.now() - startedAt }));
    return { statusCode: 200 };
  } catch (err) {
    captureError(err, { fn: "send-digest" });
    console.error("[send-digest] failed:", err);
    return { statusCode: 500 };
  }
};

exports.handler = schedule("0 9-11 * * *", handler);
