/**
 * Monthly due-diligence report (build plan S6).
 *
 *   monthRange / previousMonthKey / …   month helpers ("YYYY-MM", UTC)
 *   buildReport(inputs)                 pure: rows in → report JSON out
 *   loadReportInputs(supabase, userId, month)   the queries behind it
 *   generateReport(supabase, userId, month)     load + build
 *
 * The report states "No adverse findings across N sources" ONLY when that is
 * true and the month's coverage was complete: every supplier was scanned at
 * least once, every enabled watchlist has been downloaded, and every supplier
 * has been screened. Otherwise it says what was found or what was missing.
 *
 * Watchlist results are potential name matches, not determinations.
 */

const { categoryLabel } = require("./risk-categories");
const { ACTION_LABELS } = require("./actions");
const { listStatus } = require("./screening/lists");

const REPORT_VERSION = 1;
const MONTH_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;
const ADVERSE = new Set(["medium", "high", "critical"]);
const SEVERITY_RANK = { low: 0, medium: 1, high: 2, critical: 3 };
const BASELINE_DAYS = 62;      // how far back to look for the score before the month
const MAX_ACTIONS = 300;
const MAX_FINDINGS_PER_SUPPLIER = 5;
const IN_CHUNK = 200;
const DAY_MS = 24 * 60 * 60 * 1000;
const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

// ─── Months ──────────────────────────────────────────────────────────────────

function isMonthKey(value) {
  return typeof value === "string" && MONTH_RE.test(value);
}

function monthKey(date) {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** { start, end } as Dates: [start, end) in UTC. */
function monthRange(key) {
  const m = MONTH_RE.exec(key ?? "");
  if (!m) throw new Error(`Invalid month: ${key}`);
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1;
  return { start: new Date(Date.UTC(y, mo, 1)), end: new Date(Date.UTC(y, mo + 1, 1)) };
}

function previousMonthKey(now = new Date()) {
  return monthKey(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)));
}

function currentMonthKey(now = new Date()) {
  return monthKey(now);
}

/** "November 2026" */
function monthLabel(key) {
  const { start } = monthRange(key);
  return `${MONTH_NAMES[start.getUTCMonth()]} ${start.getUTCFullYear()}`;
}

/** The most recent `count` month keys, newest first, ending with `now`'s month. */
function recentMonths(count, now = new Date()) {
  const out = [];
  for (let i = 0; i < count; i++) {
    out.push(monthKey(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1))));
  }
  return out;
}

// ─── Pure builder ────────────────────────────────────────────────────────────

function hostOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "").toLowerCase() || null;
  } catch {
    return null;
  }
}

function plural(n, one, many = `${one}s`) {
  return `${n} ${n === 1 ? one : many}`;
}

/**
 * @param {{
 *   month: string,                     // "YYYY-MM"
 *   now?: Date,                        // when the report is generated
 *   suppliers: Array<{ id, name, country?, created_at, last_screened_at? }>,
 *   scores: Array<{ id, supplier_id, score, created_at }>,   // up to month end
 *   signals: Array<{ score_id, type, severity, summary, source_url?, source_title?, signal_date? }>,
 *   jobs: Array<{ supplier_id, mode?, outcome?, finished_at }>, // done jobs in the month
 *   lists: Array<{ id, name, publisher, entry_count, last_synced_at, last_error? }>,
 *   matches: Array<{ supplier_id, list_id, entry_name, status, first_seen_at, reviewed_at?, reviewed_by? }>,
 *   actions: Array<{ supplier_id, supplier_name, action, subject_label?, note?, actor_name, created_at }>,
 * }} input
 */
function buildReport(input) {
  const { month } = input;
  const now = input.now ?? new Date();
  const { start, end } = monthRange(month);
  const partial = now < end;
  const asOf = partial ? now : end;
  const t = (iso) => new Date(iso).getTime();

  // Suppliers that existed during the month.
  const suppliers = (input.suppliers ?? [])
    .filter((s) => t(s.created_at) < end.getTime())
    .sort((a, b) => a.name.localeCompare(b.name));
  const ids = new Set(suppliers.map((s) => s.id));

  // Scores: last before the month (baseline) and last inside it.
  const scores = (input.scores ?? [])
    .filter((s) => ids.has(s.supplier_id) && t(s.created_at) < end.getTime())
    .sort((a, b) => t(a.created_at) - t(b.created_at));
  const baseline = new Map();
  const latest = new Map();
  const monthScoreIds = new Map(); // score id → supplier id
  for (const s of scores) {
    if (t(s.created_at) < start.getTime()) baseline.set(s.supplier_id, s);
    else {
      latest.set(s.supplier_id, s);
      monthScoreIds.set(s.id, s.supplier_id);
    }
  }

  // Findings = signals from this month's scores.
  const findings = (input.signals ?? [])
    .filter((sig) => monthScoreIds.has(sig.score_id))
    .map((sig) => ({ ...sig, supplier_id: monthScoreIds.get(sig.score_id) }));
  const adverse = findings.filter((f) => ADVERSE.has(f.severity));
  const newsSources = new Set(findings.map((f) => hostOf(f.source_url)).filter(Boolean));

  const categoryCounts = new Map();
  for (const f of findings) {
    const c = categoryCounts.get(f.type) ?? { key: f.type, label: categoryLabel(f.type), findings: 0, adverse: 0 };
    c.findings++;
    if (ADVERSE.has(f.severity)) c.adverse++;
    categoryCounts.set(f.type, c);
  }
  const categories = [...categoryCounts.values()].sort((a, b) => b.adverse - a.adverse || b.findings - a.findings);

  // Scans: completed jobs in the month (full scores and light checks).
  const jobs = (input.jobs ?? []).filter(
    (j) => j.finished_at && t(j.finished_at) >= start.getTime() && t(j.finished_at) < end.getTime(),
  );
  const scanned = new Set(jobs.map((j) => j.supplier_id).filter((id) => ids.has(id)));
  for (const id of latest.keys()) scanned.add(id); // a score row is a scan too

  // Watchlists.
  const lists = (input.lists ?? []).map((l) => ({
    id: l.id,
    name: l.name,
    publisher: l.publisher,
    entryCount: l.entry_count ?? 0,
    lastSyncedAt: l.last_synced_at ?? null,
    lastError: l.last_error ?? null,
  }));
  const listsChecked = lists.filter((l) => l.lastSyncedAt).length;

  // Screening matches open at report time (dismissed ones are reported as cleared).
  const matches = (input.matches ?? []).filter(
    (m) => ids.has(m.supplier_id) && t(m.first_seen_at) < asOf.getTime(),
  );
  const matchesBySupplier = new Map();
  for (const m of matches) {
    if (!matchesBySupplier.has(m.supplier_id)) matchesBySupplier.set(m.supplier_id, []);
    matchesBySupplier.get(m.supplier_id).push(m);
  }
  const pendingMatches = matches.filter((m) => m.status === "pending").length;
  const confirmedMatches = matches.filter((m) => m.status === "confirmed").length;
  const dismissedMatches = matches.filter((m) => m.status === "dismissed").length;

  // Action log entries in the month.
  const actionsInMonth = (input.actions ?? [])
    .filter((a) => t(a.created_at) >= start.getTime() && t(a.created_at) < end.getTime())
    .sort((a, b) => t(b.created_at) - t(a.created_at));
  const actionsBySupplier = new Map();
  for (const a of actionsInMonth) {
    if (a.supplier_id) actionsBySupplier.set(a.supplier_id, (actionsBySupplier.get(a.supplier_id) ?? 0) + 1);
  }

  // Per-supplier rows.
  const rows = suppliers.map((s) => {
    const last = latest.get(s.id) ?? null;
    const before = baseline.get(s.id) ?? null;
    const own = findings
      .filter((f) => f.supplier_id === s.id)
      .sort((a, b) => (SEVERITY_RANK[b.severity] ?? 0) - (SEVERITY_RANK[a.severity] ?? 0));
    const sm = matchesBySupplier.get(s.id) ?? [];
    let screening = "not_screened";
    if (sm.some((m) => m.status === "confirmed")) screening = "confirmed";
    else if (sm.some((m) => m.status === "pending")) screening = "pending";
    else if (s.last_screened_at) screening = "clear";
    const endScore = last?.score ?? before?.score ?? null;
    return {
      id: s.id,
      name: s.name,
      country: s.country ?? null,
      score: endScore,
      change: last && before ? last.score - before.score : null,
      scanned: scanned.has(s.id),
      findings: own.length,
      adverse: own.filter((f) => ADVERSE.has(f.severity)).length,
      topFindings: own
        .filter((f) => ADVERSE.has(f.severity))
        .slice(0, MAX_FINDINGS_PER_SUPPLIER)
        .map((f) => ({
          category: f.type,
          categoryLabel: categoryLabel(f.type),
          severity: f.severity,
          summary: f.summary,
          sourceUrl: f.source_url ?? null,
          sourceTitle: f.source_title ?? null,
          date: f.signal_date ?? null,
        })),
      screening,
      matches: sm
        .filter((m) => m.status !== "dismissed")
        .map((m) => ({ listId: m.list_id, entryName: m.entry_name, status: m.status })),
      actions: actionsBySupplier.get(s.id) ?? 0,
    };
  });

  const unscanned = rows.filter((r) => !r.scanned).length;
  const unscreened = rows.filter((r) => r.screening === "not_screened").length;

  const summary = {
    suppliers: rows.length,
    scans: jobs.filter((j) => ids.has(j.supplier_id)).length,
    suppliersScanned: rows.length - unscanned,
    findings: findings.length,
    adverseFindings: adverse.length,
    newsSources: newsSources.size,
    listsChecked,
    listsEnabled: lists.length,
    pendingMatches,
    confirmedMatches,
    dismissedMatches,
    actions: actionsInMonth.length,
  };

  return {
    version: REPORT_VERSION,
    month,
    monthLabel: monthLabel(month),
    period: { start: start.toISOString(), end: end.toISOString() },
    generatedAt: now.toISOString(),
    partial,
    statement: statementFor(summary, { unscanned, unscreened, partial }),
    summary,
    categories,
    lists,
    suppliers: rows,
    actions: actionsInMonth.slice(0, MAX_ACTIONS).map((a) => ({
      date: a.created_at,
      supplierName: a.supplier_name,
      action: a.action,
      actionLabel: ACTION_LABELS[a.action] ?? a.action,
      subject: a.subject_label ?? null,
      note: a.note ?? null,
      actor: a.actor_name,
    })),
    actionsTruncated: actionsInMonth.length > MAX_ACTIONS,
  };
}

/**
 * The headline sentence. kind: "empty" | "findings" | "incomplete" | "clear".
 * "clear" (no adverse findings across N sources) only when every check ran.
 */
function statementFor(summary, { unscanned, unscreened, partial }) {
  if (summary.suppliers === 0) {
    return { kind: "empty", text: "No suppliers were monitored in this period." };
  }
  const open = summary.pendingMatches + summary.confirmedMatches;
  if (summary.adverseFindings > 0 || open > 0) {
    const parts = [];
    if (summary.adverseFindings > 0) parts.push(plural(summary.adverseFindings, "adverse finding"));
    if (summary.confirmedMatches > 0) parts.push(plural(summary.confirmedMatches, "confirmed watchlist match", "confirmed watchlist matches"));
    if (summary.pendingMatches > 0) parts.push(plural(summary.pendingMatches, "potential watchlist match awaiting review", "potential watchlist matches awaiting review"));
    return { kind: "findings", text: `${parts.join(", ")} — details below.` };
  }
  const gaps = [];
  if (unscanned > 0) gaps.push(`${plural(unscanned, "supplier was", "suppliers were")} not scanned`);
  if (summary.listsChecked < summary.listsEnabled || summary.listsEnabled === 0) {
    gaps.push("not every watchlist could be downloaded");
  }
  if (unscreened > 0) gaps.push(`${plural(unscreened, "supplier has", "suppliers have")} not been screened against the watchlists yet`);
  if (gaps.length > 0) {
    return {
      kind: "incomplete",
      text: `No adverse findings were recorded, but coverage was incomplete: ${gaps.join("; ")}.`,
    };
  }
  const n = summary.newsSources + summary.listsChecked;
  const detail =
    `${plural(summary.newsSources, "news source")} found in ${plural(summary.scans, "scan")}, ` +
    `and ${plural(summary.listsChecked, "watchlist")}`;
  return {
    kind: "clear",
    text: `No adverse findings across ${plural(n, "source")} (${detail})${partial ? " so far this month" : ""}.`,
  };
}

// ─── Loading ─────────────────────────────────────────────────────────────────

function chunk(arr, size) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

async function selectIn(supabase, table, columns, column, values, refine = (q) => q) {
  const rows = [];
  for (const part of chunk(values, IN_CHUNK)) {
    const { data, error } = await refine(supabase.from(table).select(columns).in(column, part));
    if (error) throw error;
    rows.push(...(data ?? []));
  }
  return rows;
}

async function loadReportInputs(supabase, userId, month) {
  const { start, end } = monthRange(month);
  const startIso = start.toISOString();
  const endIso = end.toISOString();

  const { data: suppliers, error: supErr } = await supabase
    .from("suppliers")
    .select("id, name, country, created_at, last_screened_at")
    .eq("user_id", userId)
    .lt("created_at", endIso)
    .limit(5000);
  if (supErr) throw supErr;
  const ids = (suppliers ?? []).map((s) => s.id);

  const since = new Date(start.getTime() - BASELINE_DAYS * DAY_MS).toISOString();
  const scores = ids.length
    ? await selectIn(supabase, "supplier_scores", "id, supplier_id, score, created_at", "supplier_id", ids,
        (q) => q.gte("created_at", since).lt("created_at", endIso))
    : [];
  // Postgres returns "+00:00" timestamps, so compare as dates, not strings.
  const monthScoreIds = scores
    .filter((s) => new Date(s.created_at).getTime() >= start.getTime())
    .map((s) => s.id);
  const signals = monthScoreIds.length
    ? await selectIn(supabase, "supplier_signals",
        "score_id, type, severity, summary, source_url, source_title, signal_date", "score_id", monthScoreIds)
    : [];

  const { data: jobs, error: jobErr } = await supabase
    .from("scan_jobs")
    .select("supplier_id, mode, outcome, finished_at")
    .eq("user_id", userId)
    .eq("status", "done")
    .gte("finished_at", startIso)
    .lt("finished_at", endIso)
    .limit(20000);
  if (jobErr) throw jobErr;

  const { data: matches, error: matchErr } = await supabase
    .from("screening_matches")
    .select("supplier_id, list_id, entry_name, status, first_seen_at, reviewed_at, reviewed_by")
    .eq("user_id", userId)
    .limit(5000);
  if (matchErr) throw matchErr;

  const { data: actions, error: actErr } = await supabase
    .from("supplier_actions")
    .select("supplier_id, supplier_name, action, subject_label, note, actor_name, created_at")
    .eq("user_id", userId)
    .gte("created_at", startIso)
    .lt("created_at", endIso)
    .order("created_at", { ascending: false })
    .limit(MAX_ACTIONS + 1);
  if (actErr) throw actErr;

  const lists = await listStatus(supabase);

  return {
    month,
    suppliers: suppliers ?? [],
    scores,
    signals,
    jobs: jobs ?? [],
    lists,
    matches: matches ?? [],
    actions: actions ?? [],
  };
}

async function generateReport(supabase, userId, month, now = new Date()) {
  const inputs = await loadReportInputs(supabase, userId, month);
  return buildReport({ ...inputs, now });
}

/** Saves a finished month's report; an existing snapshot is kept. */
async function saveSnapshot(supabase, userId, month, report) {
  const { error } = await supabase
    .from("monthly_reports")
    .upsert(
      { user_id: userId, month: `${month}-01`, data: report, generated_at: report.generatedAt },
      { onConflict: "user_id,month", ignoreDuplicates: true },
    );
  if (error) throw error;
}

async function loadSnapshot(supabase, userId, month) {
  const { data, error } = await supabase
    .from("monthly_reports")
    .select("data")
    .eq("user_id", userId)
    .eq("month", `${month}-01`)
    .maybeSingle();
  if (error) throw error;
  return data?.data ?? null;
}

module.exports = {
  REPORT_VERSION,
  isMonthKey,
  monthKey,
  monthRange,
  monthLabel,
  previousMonthKey,
  currentMonthKey,
  recentMonths,
  buildReport,
  statementFor,
  loadReportInputs,
  generateReport,
  saveSnapshot,
  loadSnapshot,
};
