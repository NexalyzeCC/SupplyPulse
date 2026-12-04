"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Loader2, Printer } from "lucide-react";
import { callFunction } from "@/lib/api-client";
import { getScoreColor, getSeverityColor } from "@/lib/utils";
import { MATCH_DISCLAIMER } from "@/lib/screening";
import { SCREENING_LABELS, type MonthlyReport, type StatementKind } from "@/lib/report";

/** "12 Nov 2026": printed reports use absolute dates, never "3 days ago". */
function day(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

/** Only http(s) links from scraped sources become clickable. */
function safeHref(url: string | null): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
}

function change(n: number | null): string {
  if (n == null) return "—";
  if (n === 0) return "±0";
  return n > 0 ? `+${n}` : `−${Math.abs(n)}`;
}

const STATEMENT_STYLE: Record<StatementKind, string> = {
  clear: "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200",
  findings: "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200",
  incomplete: "border-slate-300 bg-slate-50 text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200",
  empty: "border-slate-300 bg-slate-50 text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200",
};

const SCREENING_STYLE: Record<string, string> = {
  clear: "text-slate-500",
  pending: "font-medium text-amber-700 dark:text-amber-300",
  confirmed: "font-semibold text-red-700 dark:text-red-300",
  not_screened: "text-slate-400",
};

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="break-inside-avoid-page space-y-3">
      <h2 className="border-b border-slate-200 pb-1 text-sm font-semibold uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:text-slate-400">
        {title}
      </h2>
      {children}
    </section>
  );
}

const th = "py-2 pr-3 text-left text-xs font-semibold text-slate-500 dark:text-slate-400";
const td = "py-2 pr-3 align-top text-sm text-slate-700 dark:text-slate-200";

/** /reports/[month] — the printable monthly due-diligence report. */
export default function ReportView({ month, account }: { month: string; account: string }) {
  const [report, setReport] = useState<MonthlyReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    callFunction<{ report: MonthlyReport }>("report", { query: { month } }).then((res) => {
      if (cancelled) return;
      if (res.ok && res.data.report) setReport(res.data.report);
      else setError(res.data.error ?? "Couldn't load this report.");
    });
    return () => { cancelled = true; };
  }, [month]);

  if (error) {
    return (
      <div className="mx-auto max-w-4xl space-y-4">
        <Link href="/reports" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:underline">
          <ArrowLeft className="h-4 w-4" /> All reports
        </Link>
        <p className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">{error}</p>
      </div>
    );
  }
  if (!report) return <Loader2 className="h-5 w-5 animate-spin text-slate-400" />;

  const s = report.summary;
  const withFindings = report.suppliers.filter((r) => r.topFindings.length > 0 || r.matches.length > 0);
  const tiles: [string, string | number][] = [
    ["Suppliers monitored", s.suppliers],
    ["Scans run", s.scans],
    ["Adverse findings", s.adverseFindings],
    ["Watchlists checked", `${s.listsChecked} of ${s.listsEnabled}`],
    ["Matches to review", s.pendingMatches],
    ["Actions recorded", s.actions],
  ];

  return (
    <article className="mx-auto max-w-4xl space-y-8 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900/40 sm:p-8 print:max-w-none print:rounded-none print:border-0 print:p-0 print:shadow-none">
      <div className="flex items-center justify-between gap-3 print:hidden">
        <Link href="/reports" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:underline">
          <ArrowLeft className="h-4 w-4" /> All reports
        </Link>
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-blue-700"
        >
          <Printer className="h-4 w-4" /> Print or save as PDF
        </button>
      </div>

      <header className="space-y-1">
        <p className="text-xs font-semibold uppercase tracking-wide text-blue-600">SupplyPulse · Supplier due-diligence report</p>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
          {report.monthLabel}{report.partial && <span className="ml-2 text-base font-medium text-slate-400">(month to date)</span>}
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Account {account} · Period {day(report.period.start)} – {day(new Date(new Date(report.period.end).getTime() - 1).toISOString())} ·
          Generated {day(report.generatedAt)}
        </p>
      </header>

      <p className={`rounded-xl border p-4 text-sm font-medium ${STATEMENT_STYLE[report.statement.kind]}`}>
        {report.statement.text}
      </p>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {tiles.map(([label, value]) => (
          <div key={label} className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
            <p className="text-xs text-slate-500 dark:text-slate-400">{label}</p>
            <p className="mt-1 text-xl font-semibold text-slate-900 dark:text-slate-100">{value}</p>
          </div>
        ))}
      </div>

      <Section title="Suppliers">
        {report.suppliers.length === 0 ? (
          <p className="text-sm text-slate-500">No suppliers in this period.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px]">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800">
                  <th className={th}>Supplier</th>
                  <th className={th}>Score</th>
                  <th className={th}>Change</th>
                  <th className={th}>Adverse findings</th>
                  <th className={th}>Watchlists</th>
                  <th className={th}>Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {report.suppliers.map((r) => (
                  <tr key={r.id} className="break-inside-avoid">
                    <td className={td}>
                      <span className="font-medium text-slate-900 dark:text-slate-100">{r.name}</span>
                      {r.country && <span className="text-slate-400"> · {r.country}</span>}
                      {!r.scanned && <span className="block text-xs text-slate-400">Not scanned this period</span>}
                    </td>
                    <td className={`${td} font-semibold ${r.score == null ? "text-slate-400" : getScoreColor(r.score).text}`}>
                      {r.score ?? "—"}
                    </td>
                    <td className={td}>{change(r.change)}</td>
                    <td className={td}>{r.adverse}</td>
                    <td className={`${td} ${SCREENING_STYLE[r.screening]}`}>{SCREENING_LABELS[r.screening]}</td>
                    <td className={td}>{r.actions}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <Section title="Findings to note">
        {withFindings.length === 0 ? (
          <p className="text-sm text-slate-500">No adverse findings or open watchlist matches.</p>
        ) : (
          <div className="space-y-5">
            {withFindings.map((r) => (
              <div key={r.id} className="break-inside-avoid space-y-2">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{r.name}</h3>
                {r.matches.map((m) => (
                  <p key={`${m.listId}:${m.entryName}`} className="text-sm text-slate-700 dark:text-slate-200">
                    <span className={m.status === "confirmed" ? "font-semibold text-red-700 dark:text-red-300" : "font-medium text-amber-700 dark:text-amber-300"}>
                      {m.status === "confirmed" ? "Confirmed watchlist match" : "Potential watchlist match, awaiting review"}
                    </span>
                    {": "}{m.entryName} <span className="text-slate-400">({m.listId})</span>
                  </p>
                ))}
                <ul className="space-y-1.5">
                  {r.topFindings.map((f, i) => {
                    const href = safeHref(f.sourceUrl);
                    return (
                      <li key={i} className="text-sm text-slate-700 dark:text-slate-200">
                        <span className={`mr-1.5 rounded px-1.5 py-0.5 text-[11px] font-medium ${getSeverityColor(f.severity).badge}`}>
                          {f.severity}
                        </span>
                        <span className="font-medium">{f.categoryLabel}:</span> {f.summary}
                        {href && (
                          <>
                            {" "}
                            <a href={href} target="_blank" rel="noopener noreferrer" className="text-xs text-blue-600 hover:underline">
                              {f.sourceTitle || new URL(href).hostname}
                            </a>
                          </>
                        )}
                        {f.date && <span className="text-xs text-slate-400"> · {day(f.date)}</span>}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        )}
      </Section>

      {report.categories.length > 0 && (
        <Section title="Findings by risk category">
          <table className="w-full">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800">
                <th className={th}>Category</th>
                <th className={th}>All findings</th>
                <th className={th}>Adverse (medium or worse)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {report.categories.map((c) => (
                <tr key={c.key}>
                  <td className={td}>{c.label}</td>
                  <td className={td}>{c.findings}</td>
                  <td className={td}>{c.adverse}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>
      )}

      <Section title="Watchlists checked">
        <table className="w-full">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800">
              <th className={th}>List</th>
              <th className={th}>Publisher</th>
              <th className={th}>Entries</th>
              <th className={th}>Last updated</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {report.lists.map((l) => (
              <tr key={l.id}>
                <td className={td}>{l.name}</td>
                <td className={td}>{l.publisher}</td>
                <td className={td}>{l.entryCount.toLocaleString("en-GB")}</td>
                <td className={td}>{l.lastSyncedAt ? day(l.lastSyncedAt) : <span className="text-slate-400">Not downloaded yet</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {MATCH_DISCLAIMER} A person on your team confirms or dismisses each one.
          {s.dismissedMatches > 0 && ` ${s.dismissedMatches} potential match${s.dismissedMatches === 1 ? " was" : "es were"} reviewed and dismissed.`}
        </p>
      </Section>

      <Section title="Actions taken">
        {report.actions.length === 0 ? (
          <p className="text-sm text-slate-500">No actions were recorded in this period.</p>
        ) : (
          <>
            <table className="w-full">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800">
                  <th className={th}>Date</th>
                  <th className={th}>Supplier</th>
                  <th className={th}>Action</th>
                  <th className={th}>By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {report.actions.map((a, i) => (
                  <tr key={i} className="break-inside-avoid">
                    <td className={`${td} whitespace-nowrap`}>{day(a.date)}</td>
                    <td className={td}>{a.supplierName}</td>
                    <td className={td}>
                      {a.actionLabel}
                      {a.subject && <span className="block text-xs text-slate-500">{a.subject}</span>}
                      {a.note && <span className="block text-xs text-slate-500">“{a.note}”</span>}
                    </td>
                    <td className={td}>{a.actor}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {report.actionsTruncated && (
              <p className="text-xs text-slate-500">Only the most recent {report.actions.length} actions are shown.</p>
            )}
          </>
        )}
      </Section>

      <footer className="border-t border-slate-200 pt-4 text-xs leading-relaxed text-slate-500 dark:border-slate-800 dark:text-slate-400">
        SupplyPulse reports what public web sources and official watchlists said during this period. Scores and
        findings are produced automatically and may be incomplete; watchlist results are potential name matches,
        not determinations. This report is not legal advice. How scores and screening work is described on the Methodology page of supplypulse.online.
        {!report.partial && " This report was saved after the month ended and does not change afterwards."}
      </footer>
    </article>
  );
}
