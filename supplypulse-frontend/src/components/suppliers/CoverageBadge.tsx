import { Info } from "lucide-react";
import { COVERAGE_EXPLAINER, COVERAGE_LABELS, type Coverage } from "@/lib/coverage";

const STYLES: Record<Coverage["level"], string> = {
  good:    "bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-500/30",
  limited: "bg-amber-50 text-amber-700 ring-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-500/30",
  low:     "bg-slate-100 text-slate-600 ring-slate-200 dark:bg-slate-700/40 dark:text-slate-300 dark:ring-slate-600",
};

/** "Good / Limited / Low (few public sources)" — see src/lib/coverage.ts. */
export default function CoverageBadge({ coverage, detailed = false }: { coverage: Coverage; detailed?: boolean }) {
  const counts = `${coverage.signals} signal${coverage.signals === 1 ? "" : "s"} from ${coverage.sources} source${coverage.sources === 1 ? "" : "s"} in 90 days`;
  return (
    <span className="inline-flex flex-col gap-1">
      <span
        title={`${counts}. ${COVERAGE_EXPLAINER}`}
        className={`inline-flex w-fit items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${STYLES[coverage.level]}`}
      >
        <Info className="h-3 w-3" aria-hidden />
        {COVERAGE_LABELS[coverage.level]}
      </span>
      {detailed && (
        <span className="text-[11px] text-slate-400 dark:text-slate-500">
          {counts}.{coverage.level === "low" ? " Low coverage means few public sources, not low risk." : ""}
        </span>
      )}
    </span>
  );
}
