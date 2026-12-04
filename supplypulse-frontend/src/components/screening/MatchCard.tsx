"use client";

import { useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Loader2, ShieldAlert } from "lucide-react";
import {
  ACTIONS_CHANGED_EVENT,
  callFunction,
  rememberActorName,
  rememberedActorName,
} from "@/lib/api-client";
import { MATCH_DISCLAIMER, type ScreeningMatch } from "@/lib/screening";
import { formatDate } from "@/lib/utils";

const STATUS_CLS: Record<ScreeningMatch["status"], string> = {
  pending:   "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300",
  confirmed: "bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300",
  dismissed: "bg-slate-100 text-slate-600 dark:bg-slate-700/50 dark:text-slate-300",
};
const STATUS_LABEL: Record<ScreeningMatch["status"], string> = {
  pending: "Needs review", confirmed: "Confirmed match", dismissed: "Dismissed",
};

export default function MatchCard({
  match,
  listName,
  defaultActor,
  showSupplier = false,
  onChange,
}: {
  match: ScreeningMatch;
  listName: string;
  defaultActor: string;
  showSupplier?: boolean;
  onChange: (m: ScreeningMatch) => void;
}) {
  const [deciding, setDeciding] = useState<"confirmed" | "dismissed" | null>(null);
  const [note, setNote] = useState("");
  const [actor, setActor] = useState(() => rememberedActorName(defaultActor));
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!deciding || !actor.trim()) return;
    setBusy(true);
    const { ok, data } = await callFunction<{ match: ScreeningMatch }>("screening", {
      method: "POST",
      body: { matchId: match.id, decision: deciding, note: note.trim() || null, actorName: actor.trim() },
    });
    setBusy(false);
    if (!ok) {
      toast.error("Couldn't save the decision", { description: data.error ?? "Please try again." });
      return;
    }
    rememberActorName(actor.trim());
    toast.success(deciding === "confirmed" ? "Match confirmed" : "Match dismissed");
    setDeciding(null);
    setNote("");
    onChange(data.match);
    window.dispatchEvent(new Event(ACTIONS_CHANGED_EVENT));
  }

  return (
    <li className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          {showSupplier && match.supplier_name && (
            <Link href={`/suppliers/${match.supplier_id}`} className="text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400">
              {match.supplier_name}
            </Link>
          )}
          <p className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
            <ShieldAlert className="h-4 w-4 shrink-0 text-amber-500" />
            {match.entry_name}
          </p>
          {match.matched_name !== match.entry_name && (
            <p className="text-xs text-slate-500 dark:text-slate-400">Matched on: {match.matched_name}</p>
          )}
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {listName}
            {match.entry_programs.length > 0 && ` · ${match.entry_programs.slice(0, 3).join(", ")}`}
            {match.entry_countries.length > 0 && ` · ${match.entry_countries.slice(0, 3).join(", ")}`}
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${STATUS_CLS[match.status]}`}>
            {STATUS_LABEL[match.status]}
          </span>
          <span className="text-[10px] text-slate-400">Name similarity {Math.round(match.score * 100)}%</span>
        </div>
      </div>

      <p className="mt-2 text-[11px] italic text-slate-400 dark:text-slate-500">{MATCH_DISCLAIMER}</p>

      {match.reviewed_at && (
        <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">
          {STATUS_LABEL[match.status]} by {match.reviewed_by} on {formatDate(match.reviewed_at)}
          {match.review_note ? ` — “${match.review_note}”` : ""}
        </p>
      )}

      {deciding ? (
        <div className="mt-3 space-y-2">
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={2000}
            rows={2}
            placeholder={deciding === "confirmed" ? "What makes this the same company?" : "Why is this a different company? (e.g. different country, registration no.)"}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
          <div className="flex flex-wrap items-center gap-2">
            <input
              value={actor}
              onChange={(e) => setActor(e.target.value)}
              maxLength={100}
              placeholder="Your name"
              aria-label="Your name"
              className="h-8 w-48 rounded-lg border border-slate-300 bg-white px-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
            <button
              type="button"
              onClick={submit}
              disabled={busy || !actor.trim()}
              className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              {busy && <Loader2 className="h-3 w-3 animate-spin" />}
              Save {deciding === "confirmed" ? "confirmation" : "dismissal"}
            </button>
            <button type="button" onClick={() => setDeciding(null)} className="text-xs text-slate-500 hover:underline">
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-3 flex gap-2">
          {match.status !== "confirmed" && (
            <button
              type="button"
              onClick={() => setDeciding("confirmed")}
              className="rounded-lg border border-red-300 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 dark:border-red-500/40 dark:text-red-300 dark:hover:bg-red-500/10"
            >
              Same company — confirm
            </button>
          )}
          {match.status !== "dismissed" && (
            <button
              type="button"
              onClick={() => setDeciding("dismissed")}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Different company — dismiss
            </button>
          )}
        </div>
      )}
    </li>
  );
}
