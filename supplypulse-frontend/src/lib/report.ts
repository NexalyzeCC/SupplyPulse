/**
 * Shape of the monthly due-diligence report built by
 * netlify/functions/lib/report.js (served by the `report` function).
 */

export type StatementKind = "empty" | "findings" | "incomplete" | "clear";
export type ScreeningState = "clear" | "pending" | "confirmed" | "not_screened";

export interface ReportFinding {
  category: string;
  categoryLabel: string;
  severity: "low" | "medium" | "high" | "critical";
  summary: string;
  sourceUrl: string | null;
  sourceTitle: string | null;
  date: string | null;
}

export interface ReportSupplier {
  id: string;
  name: string;
  country: string | null;
  score: number | null;
  change: number | null;
  scanned: boolean;
  findings: number;
  adverse: number;
  topFindings: ReportFinding[];
  screening: ScreeningState;
  matches: { listId: string; entryName: string; status: "pending" | "confirmed" }[];
  actions: number;
}

export interface MonthlyReport {
  version: number;
  month: string;
  monthLabel: string;
  period: { start: string; end: string };
  generatedAt: string;
  partial: boolean;
  statement: { kind: StatementKind; text: string };
  summary: {
    suppliers: number;
    scans: number;
    suppliersScanned: number;
    findings: number;
    adverseFindings: number;
    newsSources: number;
    listsChecked: number;
    listsEnabled: number;
    pendingMatches: number;
    confirmedMatches: number;
    dismissedMatches: number;
    actions: number;
  };
  categories: { key: string; label: string; findings: number; adverse: number }[];
  lists: {
    id: string;
    name: string;
    publisher: string;
    entryCount: number;
    lastSyncedAt: string | null;
    lastError: string | null;
  }[];
  suppliers: ReportSupplier[];
  actions: {
    date: string;
    supplierName: string;
    action: string;
    actionLabel: string;
    subject: string | null;
    note: string | null;
    actor: string;
  }[];
  actionsTruncated: boolean;
}

export interface ReportMonth {
  month: string;
  label: string;
  saved: boolean;
  partial: boolean;
}

export const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

export const SCREENING_LABELS: Record<ScreeningState, string> = {
  clear: "No open matches",
  pending: "Match to review",
  confirmed: "Confirmed match",
  not_screened: "Not screened yet",
};
