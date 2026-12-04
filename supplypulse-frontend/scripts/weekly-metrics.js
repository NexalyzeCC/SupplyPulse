#!/usr/bin/env node
/**
 * weekly-metrics — read-only Monday report for the founders (build plan,
 * "How we know it's working"). Prints Markdown; paste it into the team doc.
 *
 *   netlify dev:exec --context production node supplypulse-frontend/scripts/weekly-metrics.js
 *   … weekly-metrics.js --days 14     # a different window (default 7)
 *
 * Sections: targets, signups, activation, active users, scans, cost by plan,
 * top errors, email delivery, grants expiring soon, and one row per partner.
 * Writes nothing. "Active" = signed in during the window (Supabase's
 * last_sign_in_at); token refreshes don't count, so it undercounts a little.
 */

const { serviceClient, listAllUsers, selectAll } = require("./lib/admin");
const { resolvePlan, utcDate, PLAN_COLUMNS } = require("../netlify/functions/lib/plan");

const DAY_MS = 24 * 60 * 60 * 1000;
const TIER_NAMES = { starter: "Free", pro: "Teams", enterprise: "Business" };
const EXPIRY_WARNING_DAYS = 21;
// Success targets from the build plan (31 January).
const TARGETS = { partnerAccounts: 5, weeklyActivePartners: 3, partnerSuppliers: 150 };

const pct = (n, d) => (d ? `${Math.round((n / d) * 100)}%` : "–");
const usd = (n) => `$${(Number(n) || 0).toFixed(2)}`;
const within = (iso, sinceMs) => Boolean(iso) && Date.parse(iso) >= sinceMs;

function table(head, rows) {
  if (rows.length === 0) return "_none_\n";
  // Backslashes first, then pipes, so a value ending in "\" can't swallow
  // the escape; newlines would end the table row.
  const cell = (c) => String(c ?? "").replace(/\\/g, "\\\\").replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
  const line = (cells) => `| ${cells.map(cell).join(" | ")} |`;
  return [line(head), line(head.map(() => "---")), ...rows.map(line)].join("\n") + "\n";
}

function topCounts(values, n = 5) {
  const counts = new Map();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, n);
}

/** Plan bucket used for cost and partner rows: "Teams", "Partner Teams", … */
function planBucket(plan) {
  const name = TIER_NAMES[plan.tier];
  if (plan.source !== "grant") return name;
  return `${plan.grant.kind === "invoice" ? "Invoiced" : "Partner"} ${name}`;
}

/**
 * Pure: builds the report from loaded rows. Exported for tests.
 * @param {{ users, subs, suppliers, recipients, prefs, jobs, emails }} data
 *   jobs/emails: only rows created inside the window.
 */
function buildReport(data, { now = new Date(), days = 7 } = {}) {
  const sinceMs = now.getTime() - days * DAY_MS;
  const today = utcDate(now);
  const out = [];

  const subByUser = new Map(data.subs.map((s) => [s.user_id, s]));
  const planOf = (userId) => resolvePlan(subByUser.get(userId), now);
  const emailOf = new Map(data.users.map((u) => [u.id, u.email ?? u.id]));

  const suppliersByUser = new Map();
  for (const s of data.suppliers) {
    if (!suppliersByUser.has(s.user_id)) suppliersByUser.set(s.user_id, []);
    suppliersByUser.get(s.user_id).push(s);
  }
  const verifiedEmailUsers = new Set(
    data.recipients.filter((r) => r.channel === "email" && r.verified_at && r.enabled !== false).map((r) => r.user_id),
  );
  const prefUsers = new Set(data.prefs.map((p) => p.user_id));

  // Partners = anyone holding a grant row (running or expired), so expired
  // partners stay visible until revoked.
  const partnerSubs = data.subs.filter((s) => s.grant_tier);
  const partnerIds = new Set(partnerSubs.map((s) => s.user_id));
  const usersById = new Map(data.users.map((u) => [u.id, u]));

  out.push(`# SupplyPulse weekly metrics — ${today}`);
  out.push(`_Window: last ${days} days (since ${new Date(sinceMs).toISOString().slice(0, 10)})._\n`);

  // ── Targets ──────────────────────────────────────────────────────────────
  const runningPartners = partnerSubs.filter((s) => planOf(s.user_id).source === "grant" && s.grant_kind === "partner");
  const activePartners = runningPartners.filter((s) => within(usersById.get(s.user_id)?.last_sign_in_at, sinceMs));
  const partnerSupplierCount = runningPartners.reduce((n, s) => n + (suppliersByUser.get(s.user_id)?.length ?? 0), 0);
  out.push("## Targets (31 Jan)");
  out.push(table(["Measure", "Now", "Target"], [
    ["Partner accounts (running)", runningPartners.length, `≥ ${TARGETS.partnerAccounts}`],
    ["Partners signed in this window", activePartners.length, `≥ ${TARGETS.weeklyActivePartners}`],
    ["Suppliers monitored by partners", partnerSupplierCount, `≥ ${TARGETS.partnerSuppliers}`],
  ]));

  // ── Signups and activation ───────────────────────────────────────────────
  const newUsers = data.users.filter((u) => within(u.created_at, sinceMs));
  out.push("## Signups");
  out.push(`${newUsers.length} new this window · ${data.users.length} accounts in total\n`);

  const funnel = (users) => {
    const added = users.filter((u) => (suppliersByUser.get(u.id)?.length ?? 0) > 0);
    const scored = users.filter((u) => (suppliersByUser.get(u.id) ?? []).some((s) => s.last_scored_at));
    const alerts = users.filter((u) => verifiedEmailUsers.has(u.id));
    const digest = users.filter((u) => prefUsers.has(u.id));
    return [added.length, scored.length, alerts.length, digest.length];
  };
  const recent = data.users.filter((u) => within(u.created_at, now.getTime() - 28 * DAY_MS));
  const fAll = funnel(data.users);
  const fRecent = funnel(recent);
  out.push("## Activation");
  out.push(table(["Step", `Signed up last 28 days (${recent.length})`, `All accounts (${data.users.length})`], [
    ["Added a supplier", `${fRecent[0]} (${pct(fRecent[0], recent.length)})`, `${fAll[0]} (${pct(fAll[0], data.users.length)})`],
    ["Has a scored supplier", `${fRecent[1]} (${pct(fRecent[1], recent.length)})`, `${fAll[1]} (${pct(fAll[1], data.users.length)})`],
    ["Verified alert email", `${fRecent[2]} (${pct(fRecent[2], recent.length)})`, `${fAll[2]} (${pct(fAll[2], data.users.length)})`],
    ["Chose digest frequency", `${fRecent[3]} (${pct(fRecent[3], recent.length)})`, `${fAll[3]} (${pct(fAll[3], data.users.length)})`],
  ]));

  // ── Active users ─────────────────────────────────────────────────────────
  const active = data.users.filter((u) => within(u.last_sign_in_at, sinceMs));
  const activeByPlan = topCounts(active.map((u) => planBucket(planOf(u.id))), 10);
  out.push("## Active users (signed in this window)");
  out.push(`${active.length} of ${data.users.length}\n`);
  out.push(table(["Plan", "Active"], activeByPlan));

  // ── Screening and action log ─────────────────────────────────────────────
  const matches = data.matches ?? [];
  const actions = data.actions ?? [];
  const matchCount = (status) => matches.filter((m) => m.status === status).length;
  out.push("## Screening and action log");
  out.push(table(["Measure", "Now"], [
    ["Watchlist matches awaiting review", matchCount("pending")],
    ["Confirmed matches", matchCount("confirmed")],
    ["Dismissed matches", matchCount("dismissed")],
    [`Actions recorded this window`, actions.length],
    [`Accounts that recorded an action this window`, new Set(actions.map((a) => a.user_id)).size],
  ]));

  // ── Scans and cost ───────────────────────────────────────────────────────
  out.push("## Scans");
  const jobKey = (j) => `${j.source} · ${j.mode} · ${j.status}${j.outcome ? ` · ${j.outcome}` : ""}`;
  out.push(table(["Source · mode · status · outcome", "Jobs"], topCounts(data.jobs.map(jobKey), 20)));

  const costByPlan = new Map();
  for (const j of data.jobs) {
    const bucket = planBucket(planOf(j.user_id));
    const row = costByPlan.get(bucket) ?? { jobs: 0, cost: 0, users: new Set() };
    row.jobs += 1;
    row.cost += Number(j.cost_usd) || 0;
    row.users.add(j.user_id);
    costByPlan.set(bucket, row);
  }
  const totalCost = [...costByPlan.values()].reduce((n, r) => n + r.cost, 0);
  out.push("## Scan cost by plan");
  out.push(table(
    ["Plan", "Accounts", "Jobs", "Cost", "Per account"],
    [...costByPlan.entries()]
      .sort((a, b) => b[1].cost - a[1].cost)
      .map(([bucket, r]) => [bucket, r.users.size, r.jobs, usd(r.cost), usd(r.cost / r.users.size)]),
  ));
  out.push(`Total: ${usd(totalCost)} (LLM + search, from scan_jobs.cost_usd)\n`);

  // ── Errors ───────────────────────────────────────────────────────────────
  const clip = (s) => String(s ?? "unknown").replace(/\s+/g, " ").slice(0, 90);
  out.push("## Top errors");
  out.push("**Failed scans**\n");
  out.push(table(["Error", "Jobs"], topCounts(data.jobs.filter((j) => j.status === "failed").map((j) => clip(j.error)))));
  out.push("**Failed emails**\n");
  out.push(table(["Error", "Emails"], topCounts(data.emails.filter((e) => e.status === "failed").map((e) => clip(e.error)))));

  // ── Email delivery ───────────────────────────────────────────────────────
  const kinds = [...new Set(data.emails.map((e) => e.kind))].sort();
  const statuses = ["sent", "skipped", "failed", "pending"];
  out.push("## Email delivery");
  out.push(table(["Kind", ...statuses], kinds.map((k) => [
    k, ...statuses.map((s) => data.emails.filter((e) => e.kind === k && e.status === s).length),
  ])));

  // ── Grants expiring ──────────────────────────────────────────────────────
  const horizon = utcDate(new Date(now.getTime() + EXPIRY_WARNING_DAYS * DAY_MS));
  const recentPast = utcDate(new Date(sinceMs));
  const expiring = partnerSubs
    .filter((s) => s.grant_until >= recentPast && s.grant_until <= horizon)
    .sort((a, b) => String(a.grant_until).localeCompare(String(b.grant_until)));
  out.push(`## Grants ending within ${EXPIRY_WARNING_DAYS} days (or just ended)`);
  out.push(table(["Account", "Kind", "Plan", "Last day", "Status"], expiring.map((s) => [
    emailOf.get(s.user_id), s.grant_kind, TIER_NAMES[s.grant_tier], s.grant_until,
    s.grant_until < today ? "ended" : "running",
  ])));

  // ── One row per partner ──────────────────────────────────────────────────
  out.push("## Partners");
  const partnerRows = [...partnerIds].map((id) => {
    const sub = subByUser.get(id);
    const sups = suppliersByUser.get(id) ?? [];
    const jobs = data.jobs.filter((j) => j.user_id === id);
    const alerts = data.emails.filter((e) => e.user_id === id && e.kind === "alert" && e.status === "sent").length;
    const lastIn = usersById.get(id)?.last_sign_in_at;
    return [
      emailOf.get(id) ?? id,
      `${sub.grant_kind} ${TIER_NAMES[sub.grant_tier]} → ${sub.grant_until}`,
      sups.length,
      sups.filter((s) => s.last_scored_at).length,
      jobs.length,
      usd(jobs.reduce((n, j) => n + (Number(j.cost_usd) || 0), 0)),
      alerts,
      lastIn ? lastIn.slice(0, 10) : "never",
      within(lastIn, sinceMs) ? "yes" : "no",
    ];
  }).sort((a, b) => b[2] - a[2]);
  out.push(table(
    ["Account", "Grant", "Suppliers", "Scored", "Scans", "Cost", "Alerts sent", "Last sign-in", "Active"],
    partnerRows,
  ));

  return out.join("\n");
}

function parseDays(argv) {
  const i = argv.indexOf("--days");
  if (i === -1) return 7;
  const n = Number.parseInt(argv[i + 1], 10);
  if (!Number.isInteger(n) || n < 1 || n > 90) throw new Error("--days must be 1–90");
  return n;
}

async function main() {
  const days = parseDays(process.argv.slice(2));
  const now = new Date();
  const since = new Date(now.getTime() - days * DAY_MS).toISOString();
  const supabase = serviceClient();

  const [users, subs, suppliers, recipients, prefs, jobs, emails, matches, actions] = await Promise.all([
    listAllUsers(supabase),
    selectAll(supabase, "user_subscriptions", `user_id, ${PLAN_COLUMNS}`, (q) => q.order("user_id")),
    selectAll(supabase, "suppliers", "id, user_id, created_at, last_scored_at", (q) => q.order("id")),
    selectAll(supabase, "alert_recipients", "id, user_id, channel, verified_at, enabled", (q) => q.order("id")),
    selectAll(supabase, "email_preferences", "user_id, digest", (q) => q.order("user_id")),
    selectAll(supabase, "scan_jobs", "id, user_id, status, mode, source, outcome, cost_usd, error, created_at",
      (q) => q.gte("created_at", since).order("id")),
    selectAll(supabase, "email_log", "id, user_id, kind, status, error, created_at",
      (q) => q.gte("created_at", since).order("id")),
    selectAll(supabase, "screening_matches", "id, user_id, status", (q) => q.order("id")),
    selectAll(supabase, "supplier_actions", "id, user_id, action, created_at",
      (q) => q.gte("created_at", since).order("id")),
  ]);

  console.log(buildReport({ users, subs, suppliers, recipients, prefs, jobs, emails, matches, actions }, { now, days }));
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err.message ?? err);
    process.exit(1);
  });
}

module.exports = { buildReport, planBucket, parseDays, table };
