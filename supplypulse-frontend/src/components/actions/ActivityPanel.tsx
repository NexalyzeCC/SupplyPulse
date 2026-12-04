"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Activity, Loader2 } from "lucide-react";
import {
  ACTIONS_CHANGED_EVENT,
  callFunction,
  rememberActorName,
  rememberedActorName,
} from "@/lib/api-client";
import { ACTION_LABELS, USER_ACTIONS, type SupplierAction, type UserAction } from "@/lib/screening";
import { formatDate } from "@/lib/utils";

interface Finding {
  id: string;
  label: string;
}

/**
 * Activity: the append-only log of what people did about this supplier's
 * findings, and a form to add to it (actions.js).
 */
export default function ActivityPanel({
  supplierId,
  findings,
  defaultActor,
}: {
  supplierId: string;
  /** Risk signals from the latest scan that an action can be recorded against. */
  findings: Finding[];
  defaultActor: string;
}) {
  const [items, setItems] = useState<SupplierAction[] | null>(null);
  const [reload, setReload] = useState(0);
  const [open, setOpen] = useState(false);
  const [subject, setSubject] = useState<string>("supplier");
  const [action, setAction] = useState<UserAction>("reviewed");
  const [note, setNote] = useState("");
  const [actor, setActor] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    callFunction<SupplierAction[]>("actions", { query: { supplierId } }).then((res) => {
      if (!cancelled) setItems(res.ok && Array.isArray(res.data) ? res.data : []);
    });
    return () => { cancelled = true; };
  }, [supplierId, reload]);

  useEffect(() => {
    const bump = () => setReload((n) => n + 1);
    window.addEventListener(ACTIONS_CHANGED_EVENT, bump);
    return () => window.removeEventListener(ACTIONS_CHANGED_EVENT, bump);
  }, []);

  function openForm(findingId?: string) {
    setSubject(findingId ?? "supplier");
    setActor((a) => a || rememberedActorName(defaultActor));
    setOpen(true);
  }

  async function submit() {
    if (!actor.trim()) return;
    setBusy(true);
    const isSupplier = subject === "supplier";
    const { ok, data } = await callFunction<SupplierAction>("actions", {
      method: "POST",
      body: {
        supplierId,
        subjectType: isSupplier ? "supplier" : "signal",
        subjectId: isSupplier ? null : subject,
        action,
        note: note.trim() || null,
        actorName: actor.trim(),
      },
    });
    setBusy(false);
    if (!ok) {
      toast.error("Couldn't record the action", { description: data.error ?? "Please try again." });
      return;
    }
    rememberActorName(actor.trim());
    toast.success("Action recorded");
    setItems((list) => [data, ...(list ?? [])]);
    setOpen(false);
    setNote("");
  }

  const field = "w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950";

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900/40">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
            <Activity className="h-4 w-4" /> Activity
          </h2>
          <p className="text-xs text-slate-400 dark:text-slate-500">What your team did about each finding. Entries can&apos;t be edited or deleted.</p>
        </div>
        {!open && (
          <button
            type="button"
            onClick={() => openForm()}
            className="shrink-0 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
          >
            Record an action
          </button>
        )}
      </div>

      {open && (
        <div className="mt-4 space-y-2 rounded-xl bg-slate-50 p-3 dark:bg-slate-800/50">
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
            About
            <select value={subject} onChange={(e) => setSubject(e.target.value)} className={`mt-1 ${field}`}>
              <option value="supplier">This supplier in general</option>
              {findings.map((f) => (
                <option key={f.id} value={f.id}>{f.label.slice(0, 90)}</option>
              ))}
            </select>
          </label>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
            What you did
            <select value={action} onChange={(e) => setAction(e.target.value as UserAction)} className={`mt-1 ${field}`}>
              {USER_ACTIONS.map((a) => <option key={a} value={a}>{ACTION_LABELS[a]}</option>)}
            </select>
          </label>
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={2}
            maxLength={2000}
            placeholder="Note (e.g. called the supplier, asked for their audit report)"
            className={field}
          />
          <div className="flex flex-wrap items-center gap-2">
            <input value={actor} onChange={(e) => setActor(e.target.value)} maxLength={100} placeholder="Your name" aria-label="Your name" className={`${field} w-48`} />
            <button
              type="button"
              onClick={submit}
              disabled={busy || !actor.trim()}
              className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              {busy && <Loader2 className="h-3 w-3 animate-spin" />} Save
            </button>
            <button type="button" onClick={() => setOpen(false)} className="text-xs text-slate-500 hover:underline">Cancel</button>
          </div>
        </div>
      )}

      {items === null ? (
        <Loader2 className="mt-4 h-4 w-4 animate-spin text-slate-400" />
      ) : items.length === 0 ? (
        <p className="mt-4 text-sm text-slate-500">No actions recorded yet.</p>
      ) : (
        <ol className="mt-4 space-y-3 border-l border-slate-200 pl-4 dark:border-slate-700">
          {items.map((a) => (
            <li key={a.id} className="text-sm">
              <p className="font-medium text-slate-800 dark:text-slate-100">{ACTION_LABELS[a.action] ?? a.action}</p>
              {a.subject_label && a.subject_type !== "supplier" && (
                <p className="text-xs text-slate-500 dark:text-slate-400">{a.subject_label}</p>
              )}
              {a.note && <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">“{a.note}”</p>}
              <p className="mt-0.5 text-[11px] text-slate-400">{a.actor_name} · {formatDate(a.created_at)}</p>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
