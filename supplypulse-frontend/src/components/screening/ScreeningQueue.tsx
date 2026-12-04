"use client";

import { useEffect, useState } from "react";
import { Loader2, ShieldCheck } from "lucide-react";
import { callFunction } from "@/lib/api-client";
import { MATCH_DISCLAIMER, type ScreeningMatch, type WatchlistStatus } from "@/lib/screening";
import MatchCard from "@/components/screening/MatchCard";
import ListFreshness from "@/components/screening/ListFreshness";

interface Payload {
  lists: WatchlistStatus[];
  matches: ScreeningMatch[];
}

/** /screening — every pending and confirmed match across the user's suppliers. */
export default function ScreeningQueue({ defaultActor }: { defaultActor: string }) {
  const [data, setData] = useState<Payload | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    callFunction<Payload>("screening").then((res) => {
      if (cancelled) return;
      if (res.ok) setData(res.data);
      else setError(res.data.error ?? "Couldn't load screening results.");
    });
    return () => { cancelled = true; };
  }, []);

  const listName = (id: string) => data?.lists.find((l) => l.id === id)?.name ?? id;
  const pending = (data?.matches ?? []).filter((m) => m.status === "pending");
  const confirmed = (data?.matches ?? []).filter((m) => m.status === "confirmed");
  const update = (u: ScreeningMatch) =>
    setData((d) => d && { ...d, matches: d.matches.map((x) => (x.id === u.id ? { ...x, ...u } : x)) });

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <header>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">Watchlist screening</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Every supplier is checked nightly against the lists below. {MATCH_DISCLAIMER} Confirm or dismiss each
          one — your decision and note are kept in the supplier&apos;s activity log.
        </p>
      </header>

      {!data && !error && <Loader2 className="h-5 w-5 animate-spin text-slate-400" />}
      {error && <p className="text-sm text-red-600">{error}</p>}

      {data && (
        <>
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Needs review ({pending.length})</h2>
            {pending.length === 0 ? (
              <p className="mt-3 flex items-center gap-1.5 text-sm text-emerald-700 dark:text-emerald-400">
                <ShieldCheck className="h-4 w-4" /> Nothing to review.
              </p>
            ) : (
              <ul className="mt-3 space-y-3">
                {pending.map((m) => (
                  <MatchCard key={m.id} match={m} listName={listName(m.list_id)} defaultActor={defaultActor} showSupplier onChange={update} />
                ))}
              </ul>
            )}
          </section>

          {confirmed.length > 0 && (
            <section className="rounded-2xl border border-red-200 bg-white p-5 shadow-sm dark:border-red-500/30 dark:bg-slate-900">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Confirmed matches ({confirmed.length})</h2>
              <ul className="mt-3 space-y-3">
                {confirmed.map((m) => (
                  <MatchCard key={m.id} match={m} listName={listName(m.list_id)} defaultActor={defaultActor} showSupplier onChange={update} />
                ))}
              </ul>
            </section>
          )}

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <h2 className="mb-2 text-sm font-semibold text-slate-900 dark:text-slate-100">Lists checked</h2>
            <ListFreshness lists={data.lists} />
          </section>
        </>
      )}
    </div>
  );
}
