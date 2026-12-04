"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronRight, FileText, Loader2 } from "lucide-react";
import { callFunction } from "@/lib/api-client";
import type { ReportMonth } from "@/lib/report";

/** /reports — one row per month, newest first. */
export default function ReportList() {
  const [months, setMonths] = useState<ReportMonth[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    callFunction<{ months: ReportMonth[] }>("report").then((res) => {
      if (cancelled) return;
      if (res.ok) setMonths(res.data.months ?? []);
      else setError(res.data.error ?? "Couldn't load your reports.");
    });
    return () => { cancelled = true; };
  }, []);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">Monthly reports</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          A due-diligence record for each month: suppliers monitored, scans run, watchlists checked,
          findings and what your team did about them. Print one or save it as a PDF for your files or a buyer.
          Each finished month is saved on the 1st, so it reads the same whenever you open it.
        </p>
      </header>

      {error ? (
        <p className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">{error}</p>
      ) : months === null ? (
        <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
      ) : (
        <ul className="divide-y divide-slate-200 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900/40">
          {months.map((m) => (
            <li key={m.month}>
              <Link
                href={`/reports/${m.month}`}
                className="flex items-center gap-3 px-5 py-4 hover:bg-slate-50 dark:hover:bg-slate-800/50"
              >
                <FileText className="h-4 w-4 shrink-0 text-slate-400" />
                <span className="flex-1 text-sm font-medium text-slate-800 dark:text-slate-100">{m.label}</span>
                <span className="text-xs text-slate-400">
                  {m.partial ? "Month to date" : m.saved ? "Saved" : "Ready"}
                </span>
                <ChevronRight className="h-4 w-4 text-slate-300" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
