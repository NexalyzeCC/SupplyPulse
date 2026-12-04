"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
  Upload,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { apiUrl } from "@/lib/api";

// ─── API shapes (netlify/functions/supplier-import.js) ───────────────────────

type RowStatus = "ok" | "invalid" | "duplicate" | "over_limit";

interface ImportRow {
  line: number;
  name: string | null;
  country?: string | null;
  category?: string | null;
  criticality?: string;
  alert_threshold?: number;
  status: RowStatus;
  problems: string[];
}

interface ImportSummary {
  total: number;
  toAdd: number;
  duplicates: number;
  invalid: number;
  overLimit: number;
  existing: number;
  limit: number;
}

interface ImportResponse {
  dryRun: boolean;
  tier: string;
  summary: ImportSummary;
  rows: ImportRow[];
  imported?: number;
  scansQueued?: number;
  error?: string;
  message?: string;
}

const MAX_FILE_BYTES = 128 * 1024;

const STATUS_META: Record<RowStatus, { label: string; cls: string }> = {
  ok:         { label: "Will be added", cls: "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300" },
  duplicate:  { label: "Duplicate",     cls: "bg-slate-100 text-slate-600 dark:bg-slate-700/50 dark:text-slate-300" },
  invalid:    { label: "Problem",       cls: "bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300" },
  over_limit: { label: "Over limit",    cls: "bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300" },
};

async function postImport(csv: string, dryRun: boolean): Promise<{ ok: boolean; data: ImportResponse }> {
  const supabase = createClient();
  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.access_token) throw new Error("Please sign in again.");
  const res = await fetch(apiUrl("supplier-import"), {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
    body: JSON.stringify({ csv, dryRun }),
  });
  const data = (await res.json().catch(() => ({}))) as ImportResponse;
  return { ok: res.ok, data };
}

function summaryLine(s: ImportSummary): string {
  const parts = [`${s.toAdd} will be added`];
  if (s.duplicates) parts.push(`${s.duplicates} duplicate${s.duplicates === 1 ? "" : "s"}`);
  if (s.invalid) parts.push(`${s.invalid} with problems`);
  if (s.overLimit) parts.push(`${s.overLimit} over your plan's limit of ${s.limit}`);
  return parts.join(", ");
}

export default function SupplierImport() {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [csv, setCsv] = useState<string | null>(null);
  const [preview, setPreview] = useState<ImportResponse | null>(null);
  const [result, setResult] = useState<ImportResponse | null>(null);
  const [busy, setBusy] = useState<"preview" | "import" | null>(null);
  const [error, setError] = useState<string | null>(null);

  function reset() {
    setFileName(null);
    setCsv(null);
    setPreview(null);
    setResult(null);
    setError(null);
    if (inputRef.current) inputRef.current.value = "";
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    reset();
    setFileName(file.name);
    if (file.size > MAX_FILE_BYTES) {
      setError("That file is larger than 128 KB. Split it into smaller files of up to 200 suppliers.");
      return;
    }
    const text = await file.text();
    setCsv(text);
    setBusy("preview");
    try {
      const { ok, data } = await postImport(text, true);
      if (!ok) {
        setError(data.message ?? data.error ?? "We couldn't read that file.");
        return;
      }
      setPreview(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error. Please try again.");
    } finally {
      setBusy(null);
    }
  }

  async function runImport() {
    if (!csv) return;
    setBusy("import");
    try {
      const { ok, data } = await postImport(csv, false);
      if (!ok) {
        toast.error("Import failed", { description: data.message ?? data.error ?? "Please try again." });
        return;
      }
      setResult(data);
      toast.success(`${data.imported ?? 0} suppliers added`);
      router.refresh();
    } catch (err) {
      toast.error("Import failed", { description: err instanceof Error ? err.message : "Network error." });
    } finally {
      setBusy(null);
    }
  }

  const card = "rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900";

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <Link href="/dashboard" className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200">
        <ArrowLeft className="h-4 w-4" /> Back to dashboard
      </Link>

      <header>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">Import suppliers</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Upload a CSV of up to 200 suppliers. You&apos;ll see a preview, with any problems row by row, before anything is added.
        </p>
      </header>

      {/* ── Step 1: file ── */}
      <section className={`${card} p-6`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-500/10 dark:text-blue-400">
              <FileSpreadsheet className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Your supplier list</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Columns: <code>name</code> (required), <code>country</code>, <code>category</code>,{" "}
                <code>criticality</code> (low / medium / high / critical), <code>alert_threshold</code> (0–100).
              </p>
            </div>
          </div>
          <a
            href="/supplier-import-template.csv"
            download
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Download className="h-3.5 w-3.5" /> Download template
          </a>
        </div>

        <label
          htmlFor="supplier-csv"
          className="mt-5 flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-300 px-6 py-10 text-center hover:border-blue-400 dark:border-slate-700 dark:hover:border-blue-500"
        >
          {busy === "preview" ? (
            <Loader2 className="h-6 w-6 animate-spin text-blue-600" />
          ) : (
            <Upload className="h-6 w-6 text-slate-400" />
          )}
          <span className="text-sm font-medium text-slate-700 dark:text-slate-200">
            {fileName ?? "Choose a CSV file"}
          </span>
          <span className="text-xs text-slate-400">Saved from Excel or Google Sheets as CSV · up to 128 KB</span>
          <input
            ref={inputRef}
            id="supplier-csv"
            type="file"
            accept=".csv,text/csv"
            className="sr-only"
            disabled={busy !== null}
            onChange={(e) => onFile(e.target.files?.[0])}
          />
        </label>

        {error && (
          <p role="alert" className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300">
            {error}
          </p>
        )}
      </section>

      {/* ── Step 2: preview ── */}
      {preview && !result && (
        <section className={card}>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-6 py-4 dark:border-slate-800">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Preview</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">{summaryLine(preview.summary)}.</p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={reset}
                disabled={busy !== null}
                className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Choose another file
              </button>
              <button
                type="button"
                onClick={runImport}
                disabled={busy !== null || preview.summary.toAdd === 0}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {busy === "import" && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Import {preview.summary.toAdd} supplier{preview.summary.toAdd === 1 ? "" : "s"}
              </button>
            </div>
          </div>

          {preview.tier === "starter" && (
            <p className="border-b border-slate-100 px-6 py-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
              On the Free plan, new suppliers are scored in the next Monday scan, or you can scan each one once from its page.
            </p>
          )}

          <div className="max-h-[28rem] overflow-auto">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-slate-50 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-2 font-semibold">Line</th>
                  <th className="px-4 py-2 font-semibold">Supplier</th>
                  <th className="px-4 py-2 font-semibold">Country</th>
                  <th className="px-4 py-2 font-semibold">Status</th>
                  <th className="px-4 py-2 font-semibold">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {preview.rows.map((r) => (
                  <tr key={r.line} className="text-slate-700 dark:text-slate-200">
                    <td className="px-4 py-2 tabular-nums text-slate-400">{r.line}</td>
                    <td className="px-4 py-2 font-medium">{r.name || <span className="text-slate-400">—</span>}</td>
                    <td className="px-4 py-2">{r.country ?? ""}</td>
                    <td className="px-4 py-2">
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${STATUS_META[r.status].cls}`}>
                        {STATUS_META[r.status].label}
                      </span>
                    </td>
                    <td className="px-4 py-2 text-slate-500 dark:text-slate-400">{r.problems.join("; ")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* ── Step 3: done ── */}
      {result && (
        <section className={`${card} p-6`}>
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-500" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {result.imported} supplier{result.imported === 1 ? "" : "s"} added
              </h2>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                {result.scansQueued
                  ? `First scans have started for ${result.scansQueued}. Scores appear on your dashboard as they finish — usually within an hour for a full list.`
                  : "They'll be scored in the next scheduled scan."}
              </p>
              <div className="mt-4 flex gap-2">
                <Link href="/dashboard" className="rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700">
                  Go to dashboard
                </Link>
                <button type="button" onClick={reset} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800">
                  Import another file
                </button>
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
