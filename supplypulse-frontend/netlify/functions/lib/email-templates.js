/**
 * Builders for account / product emails (alerts live in email-template.js).
 * Each returns { subject, html, text } ready for sendEmail().
 */

const { appUrl, esc, paragraph, button, renderLayout } = require("./email-layout");

// Display names — keep in sync with PLANS in src/lib/plans.ts.
const PLAN_NAMES = { starter: "Free", pro: "Teams", enterprise: "Business" };
const PLAN_RANK  = { starter: 0, pro: 1, enterprise: 2 };

function planName(tier) {
  return PLAN_NAMES[tier] ?? PLAN_NAMES.starter;
}

/** @returns {"upgrade"|"downgrade"|null} null when nothing user-visible changed. */
function planChangeDirection(fromTier, toTier) {
  const from = PLAN_RANK[fromTier] ?? 0;
  const to   = PLAN_RANK[toTier] ?? 0;
  if (to > from) return "upgrade";
  if (to < from) return "downgrade";
  return null;
}

function formatLimit(limit) {
  return Number.isFinite(limit) ? String(limit) : "unlimited";
}

// ─── Alert recipient verification ────────────────────────────────────────────

/**
 * @param {{ ownerEmail: string, verifyUrl: string }} p
 */
function recipientVerifyEmail({ ownerEmail, verifyUrl }) {
  const subject = "Confirm you want SupplyPulse alerts";
  const html = renderLayout({
    title: "Confirm your email for supplier alerts",
    preheader: `${ownerEmail} added you as an alert recipient.`,
    bodyHtml:
      paragraph(
        `<strong>${esc(ownerEmail)}</strong> added this address to receive SupplyPulse ` +
        `supplier risk alerts. Confirm to start receiving them.`,
      ) +
      button(verifyUrl, "Confirm and receive alerts") +
      paragraph(
        `<br>This link expires in 7 days. If you don't recognise this, ignore the email ` +
        `and you won't receive anything.`,
      ),
  });
  const text =
    `${ownerEmail} added this address to receive SupplyPulse supplier risk alerts.\n\n` +
    `Confirm: ${verifyUrl}\n\n` +
    `This link expires in 7 days. If you don't recognise this, ignore the email.`;
  return { subject, html, text };
}

// ─── Welcome ─────────────────────────────────────────────────────────────────

function welcomeEmail() {
  const base = appUrl();
  const subject = "Welcome to SupplyPulse";
  const html = renderLayout({
    title: "Welcome to SupplyPulse",
    preheader: "Add your first supplier to start monitoring risk.",
    bodyHtml:
      paragraph(
        "Your account is ready. SupplyPulse watches news and web signals for each of " +
        "your suppliers and turns them into a 0–100 health score.",
      ) +
      paragraph(
        "<strong>Get started in two steps:</strong><br>" +
        "1. Add a supplier you depend on.<br>" +
        "2. Run a scan. Alerts reach you when a score drops below your threshold.",
      ) +
      button(`${base}/suppliers/new`, "Add your first supplier"),
  });
  const text =
    "Your SupplyPulse account is ready.\n\n" +
    "1. Add a supplier you depend on.\n" +
    "2. Run a scan. Alerts reach you when a score drops below your threshold.\n\n" +
    `Add your first supplier: ${base}/suppliers/new`;
  return { subject, html, text };
}

// ─── Plan changed ────────────────────────────────────────────────────────────

/**
 * @param {{ fromTier: string, toTier: string, supplierCount: number,
 *           newLimit: number, canceled?: boolean }} p
 */
function planChangedEmail({ fromTier, toTier, supplierCount, newLimit, canceled = false }) {
  const base = appUrl();
  const direction = planChangeDirection(fromTier, toTier);
  const to = planName(toTier);
  const from = planName(fromTier);

  const subject = canceled
    ? "Your SupplyPulse subscription has ended"
    : direction === "upgrade"
      ? `You're now on SupplyPulse ${to}`
      : `Your SupplyPulse plan changed to ${to}`;

  const overLimit = Number.isFinite(newLimit) && supplierCount > newLimit;

  let body = paragraph(
    canceled
      ? `Your ${esc(from)} subscription has ended and your account is now on the <strong>${esc(to)}</strong> plan.`
      : `Your plan changed from <strong>${esc(from)}</strong> to <strong>${esc(to)}</strong>.`,
  );
  body += paragraph(`Your plan allows ${esc(formatLimit(newLimit))} suppliers.`);
  if (overLimit) {
    body += paragraph(
      `You're watching <strong>${supplierCount}</strong> suppliers, which is over the new limit. ` +
      `Existing suppliers stay, but you can't add new ones until you're under ${newLimit}.`,
    );
  }
  body += direction === "upgrade"
    ? button(`${base}/dashboard`, "Go to your dashboard")
    : button(`${base}/profile`, "Manage your plan");

  const text =
    (canceled
      ? `Your ${from} subscription has ended. Your account is now on the ${to} plan.`
      : `Your plan changed from ${from} to ${to}.`) +
    `\nYour plan allows ${formatLimit(newLimit)} suppliers.` +
    (overLimit
      ? `\nYou're watching ${supplierCount} suppliers, over the new limit. You can't add new ones until you're under ${newLimit}.`
      : "") +
    `\n\nManage your plan: ${base}/profile`;

  return {
    subject,
    html: renderLayout({ title: subject, preheader: `Plan: ${to}`, bodyHtml: body }),
    text,
  };
}

// ─── Account deleted ─────────────────────────────────────────────────────────

/**
 * @param {{ subscriptionCanceled: boolean }} p
 */
function accountDeletedEmail({ subscriptionCanceled }) {
  const subject = "Your SupplyPulse account was deleted";
  const lines = [
    "Your SupplyPulse account and all its suppliers, scores and alert settings have been permanently deleted.",
    subscriptionCanceled
      ? "Your paid subscription was canceled, so you won't be charged again."
      : null,
    "If you didn't request this, reply to this email right away.",
  ].filter(Boolean);

  return {
    subject,
    html: renderLayout({
      title: "Your account was deleted",
      bodyHtml: lines.map((l) => paragraph(esc(l))).join(""),
    }),
    text: lines.join("\n\n"),
  };
}

// ─── Digest ──────────────────────────────────────────────────────────────────

function scoreColor(score) {
  if (score >= 70) return "#16a34a";
  if (score >= 40) return "#d97706";
  return "#dc2626";
}

function formatChange(change) {
  if (change == null) return "—";
  if (change === 0) return "±0";
  return change > 0 ? `+${change}` : `−${Math.abs(change)}`;
}

/**
 * @param {{
 *   frequency: "daily"|"weekly",
 *   rows: Array<{ name: string, score: number|null, change: number|null }>,
 *   alertsCount: number,
 *   unsubscribeUrl: string,
 * }} p
 */
function digestEmail({ frequency, rows, alertsCount, unsubscribeUrl }) {
  const base = appUrl();
  const period = frequency === "daily" ? "day" : "week";
  const scored = rows.filter((r) => r.score != null);
  const atRisk = scored.filter((r) => r.score < 40).length;

  const subject =
    `Your ${frequency} SupplyPulse digest: ` +
    (atRisk > 0 ? `${atRisk} supplier${atRisk === 1 ? "" : "s"} at risk` : "all suppliers stable");

  const summary =
    `${scored.length} supplier${scored.length === 1 ? "" : "s"} scored` +
    ` · ${atRisk} at risk` +
    ` · ${alertsCount} alert${alertsCount === 1 ? "" : "s"} this ${period}`;

  const cell = "padding:8px 0;border-bottom:1px solid #f1f5f9;font-size:14px";
  const tableRows = rows
    .map((r) => {
      const score = r.score == null
        ? `<span style="color:#94a3b8">not scanned</span>`
        : `<strong style="color:${scoreColor(r.score)}">${r.score}</strong>`;
      return `<tr>
        <td style="${cell};color:#0f172a">${esc(r.name)}</td>
        <td style="${cell};text-align:right">${score}</td>
        <td style="${cell};text-align:right;color:#64748b;width:56px">${esc(formatChange(r.change))}</td>
      </tr>`;
    })
    .join("");

  const html = renderLayout({
    title: `Your ${frequency} supplier digest`,
    preheader: summary,
    bodyHtml:
      paragraph(esc(summary)) +
      `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin:0 0 20px">
        <tr>
          <th align="left" style="font-size:12px;color:#94a3b8;font-weight:600;padding-bottom:4px">Supplier</th>
          <th align="right" style="font-size:12px;color:#94a3b8;font-weight:600;padding-bottom:4px">Score</th>
          <th align="right" style="font-size:12px;color:#94a3b8;font-weight:600;padding-bottom:4px">Change</th>
        </tr>
        ${tableRows}
      </table>` +
      button(`${base}/dashboard`, "Open dashboard"),
    footerHtml:
      `<p style="margin:0">You receive this ${esc(frequency)} digest for your SupplyPulse account. ` +
      `<a href="${esc(`${base}/profile`)}" style="color:#94a3b8">Change frequency</a> · ` +
      `<a href="${esc(unsubscribeUrl)}" style="color:#94a3b8">Unsubscribe</a></p>`,
  });

  const text =
    `${summary}\n\n` +
    rows
      .map((r) => `- ${r.name}: ${r.score == null ? "not scanned" : r.score} (${formatChange(r.change)})`)
      .join("\n") +
    `\n\nDashboard: ${base}/dashboard\nUnsubscribe: ${unsubscribeUrl}`;

  return { subject, html, text };
}

// ─── Monthly report ──────────────────────────────────────────────────────────

/**
 * The monthly due-diligence report email: the headline statement and key
 * numbers, with a link to the full printable report.
 *
 * @param {{ report: object, unsubscribeUrl: string }} p  report from lib/report.js
 */
function monthlyReportEmail({ report, unsubscribeUrl }) {
  const base = appUrl();
  const url = `${base}/reports/${report.month}`;
  const s = report.summary;
  const n = (count, one, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

  const subject = `Your ${report.monthLabel} supplier due-diligence report`;
  const facts = [
    n(s.suppliers, "supplier") + " monitored",
    n(s.scans, "scan") + " run",
    n(s.adverseFindings, "adverse finding"),
    n(s.pendingMatches, "watchlist match", "watchlist matches") + " awaiting review",
    n(s.actions, "action") + " recorded",
  ];

  const html = renderLayout({
    title: `${report.monthLabel} report`,
    preheader: report.statement.text,
    bodyHtml:
      paragraph(`<strong style="color:#0f172a">${esc(report.statement.text)}</strong>`) +
      `<ul style="margin:0 0 20px;padding-left:20px;font-size:14px;line-height:1.7;color:#475569">` +
      facts.map((f) => `<li>${esc(f)}</li>`).join("") +
      `</ul>` +
      paragraph("The full report lists every supplier, finding, watchlist checked and action your team took. " +
        "Open it to print or save it as a PDF for your files or a buyer.") +
      button(url, "Open the report") +
      paragraph(`<span style="font-size:12px;color:#94a3b8">Watchlist results are potential name matches, ` +
        `not determinations. SupplyPulse reports what public sources say; it is not legal advice.</span>`),
    footerHtml:
      `<p style="margin:0">You receive this report on the 1st of each month. ` +
      `<a href="${esc(`${base}/profile`)}" style="color:#94a3b8">Email settings</a> · ` +
      `<a href="${esc(unsubscribeUrl)}" style="color:#94a3b8">Unsubscribe</a></p>`,
  });

  const text = [
    `${report.monthLabel} report`,
    "",
    report.statement.text,
    "",
    ...facts.map((f) => `- ${f}`),
    "",
    `Open the report: ${url}`,
    "",
    "Watchlist results are potential name matches, not determinations.",
    `Unsubscribe: ${unsubscribeUrl}`,
  ].join("\n");

  return { subject, html, text };
}

// ─── Day-3 onboarding reminder ───────────────────────────────────────────────

/**
 * Sent once, ~3 days after signup, when setup isn't finished.
 *
 * @param {{ steps: Array<{ key: string, label: string, done: boolean, href: string }> }} p
 */
function onboardingReminderEmail({ steps }) {
  const base = appUrl();
  const todo = steps.filter((st) => !st.done);
  const subject = todo.some((st) => st.key === "suppliers")
    ? "Add your suppliers to start monitoring"
    : "A few steps left to finish setting up SupplyPulse";

  const list = steps
    .map((st) => {
      const mark = st.done ? "&#10003;" : "&#9675;";
      const color = st.done ? "#16a34a" : "#0f172a";
      const label = st.done
        ? esc(st.label)
        : `<a href="${esc(base + st.href)}" style="color:#2563eb">${esc(st.label)}</a>`;
      return `<li style="list-style:none;margin:0 0 6px;color:${color}">${mark}&nbsp; ${label}</li>`;
    })
    .join("");

  const html = renderLayout({
    title: "Finish setting up SupplyPulse",
    preheader: `${todo.length} step${todo.length === 1 ? "" : "s"} left`,
    bodyHtml:
      paragraph("You signed up a few days ago. Here is what is left before SupplyPulse can watch your suppliers for you:") +
      `<ul style="margin:0 0 20px;padding:0;font-size:14px;line-height:1.6">${list}</ul>` +
      paragraph("The fastest way to start is to import your supplier list as a CSV: every supplier gets " +
        "screened against the sanctions and forced-labour lists and scanned for news.") +
      button(`${base}/dashboard`, "Open SupplyPulse") +
      paragraph(`<span style="font-size:12px;color:#94a3b8">Questions? Just reply to this email.</span>`),
  });

  const text = [
    "You signed up for SupplyPulse a few days ago. What is left:",
    "",
    ...steps.map((st) => `${st.done ? "[x]" : "[ ]"} ${st.label}${st.done ? "" : ` — ${base}${st.href}`}`),
    "",
    `Open SupplyPulse: ${base}/dashboard`,
  ].join("\n");

  return { subject, html, text };
}

module.exports = {
  monthlyReportEmail,
  onboardingReminderEmail,
  PLAN_NAMES,
  planName,
  planChangeDirection,
  recipientVerifyEmail,
  welcomeEmail,
  planChangedEmail,
  accountDeletedEmail,
  digestEmail,
};