"use client";

import { useSyncExternalStore } from "react";
import Link from "next/link";
import { CheckCircle2, Circle, ListChecks, X } from "lucide-react";
import type { OnboardingStep } from "@/lib/onboarding";

// Dismissal is a per-browser preference, kept in localStorage.
const keyFor = (userId: string) => `sp:onboarding-dismissed:${userId}`;
const listeners = new Set<() => void>();
function subscribe(cb: () => void) {
  listeners.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
}

export default function OnboardingChecklist({ userId, steps }: { userId: string; steps: OnboardingStep[] }) {
  // Server snapshot = dismissed, so nothing flashes before localStorage is read.
  const dismissed = useSyncExternalStore(
    subscribe,
    () => window.localStorage.getItem(keyFor(userId)) === "1",
    () => true,
  );

  const done = steps.filter((s) => s.done).length;
  if (dismissed || done === steps.length) return null;

  function dismiss() {
    window.localStorage.setItem(keyFor(userId), "1");
    listeners.forEach((l) => l());
  }

  return (
    <section className="rounded-2xl border border-blue-200 bg-blue-50/60 p-5 shadow-sm dark:border-blue-500/30 dark:bg-blue-500/10">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-600 text-white">
            <ListChecks className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Get set up</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">{done} of {steps.length} done</p>
          </div>
        </div>
        <button
          type="button"
          onClick={dismiss}
          aria-label="Dismiss checklist"
          className="rounded-lg p-1 text-slate-400 hover:bg-white hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <ol className="mt-4 grid gap-2 sm:grid-cols-2">
        {steps.map((s) => (
          <li key={s.key}>
            <Link
              href={s.href}
              className="flex items-start gap-2.5 rounded-xl bg-white px-3 py-2.5 ring-1 ring-slate-200 hover:ring-blue-300 dark:bg-slate-900 dark:ring-slate-800 dark:hover:ring-blue-500/50"
            >
              {s.done ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
              ) : (
                <Circle className="mt-0.5 h-4 w-4 shrink-0 text-slate-300 dark:text-slate-600" />
              )}
              <span>
                <span className={`block text-sm font-medium ${s.done ? "text-slate-400 line-through dark:text-slate-500" : "text-slate-800 dark:text-slate-100"}`}>
                  {s.label}
                </span>
                {!s.done && <span className="block text-xs text-slate-500 dark:text-slate-400">{s.hint}</span>}
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}
