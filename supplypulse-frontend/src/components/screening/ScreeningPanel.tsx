"use client";

import { useEffect, useState } from "react";
import { Loader2, ShieldCheck } from "lucide-react";
import { callFunction } from "@/lib/api-client";
import type { ScreeningMatch, WatchlistStatus } from "@/lib/screening";
import { formatDate } from "@/lib/utils";
import MatchCard from "@/components/screening/MatchCard";
import ListFreshness from "@/components/screening/ListFreshness";

interface Payload {
  lastScreenedAt: string | null;
  lists: WatchlistStatus[];
  matches: ScreeningMatch[];
}

/** Watchlist screening for one supplier (supplier detail page). */
export default function ScreeningPanel({ supplierId, defaultActor }: { supplierId: string; defaultActor: string }) {
  const [data, setData] = useState<Payload | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    callFunction<Payload>("screening", { query: { supplierId } }).then((res) => {
      if (cancelled) return;
      if (res.ok) setData(res.data);
      else setError(res.data.error ?? "Couldn't load screening results.");
    });
    return () => { cancelled = true; };
  }, [supplierId]);

  const listName = (id: string) => data?.lists.find((l) => l.id === id)?.name ?? id;
  const visible = (data?.matches ?? []).filter((m) => m.status !== "dismissed");
  const dismissed = (data?.matches ?? []).filter((m) => m.status === "dismissed");

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900/40">
      <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Watchlist screening</h2>
      <p className="text-xs text-slate-400 dark:text-slate-500">
        Checked nightly against government sanctions and forced-labour lists.
      </p>

      {!data && !error && <Loader2 className="mt-4 h-4 w-4 animate-spin text-slate-400" />}
      {error && <p className="mt-3 text-xs text-red-600">{error}</p>}

      {data && (
        <>
          {!data.lastScreenedAt ? (
            <p className="mt-3 text-sm text-slate-500">Not screened yet — results appear within a few minutes of adding a supplier.</p>
          ) : visible.length === 0 ? (
            <p className="mt-3 flex items-center gap-1.5 text-sm text-emerald-700 dark:text-emerald-400">
              <ShieldCheck className="h-4 w-4" /> No potential matches on the lists below.
            </p>
          ) : (
            <ul className="mt-3 space-y-3">
              {visible.map((m) => (
                <MatchCard
                  key={m.id}
                  match={m}
                  listName={listName(m.list_id)}
                  defaultActor={defaultActor}
                  onChange={(u) => setData((d) => d && { ...d, matches: d.matches.map((x) => (x.id === u.id ? u : x)) })}
                />
              ))}
            </ul>
          )}

          {dismissed.length > 0 && (
            <details className="mt-3 text-xs text-slate-500">
              <summary className="cursor-pointer">{dismissed.length} dismissed match{dismissed.length === 1 ? "" : "es"}</summary>
              <ul className="mt-2 space-y-3">
                {dismissed.map((m) => (
                  <MatchCard
                    key={m.id}
                    match={m}
                    listName={listName(m.list_id)}
                    defaultActor={defaultActor}
                    onChange={(u) => setData((d) => d && { ...d, matches: d.matches.map((x) => (x.id === u.id ? u : x)) })}
                  />
                ))}
              </ul>
            </details>
          )}

          <div className="mt-4 border-t border-slate-100 pt-3 dark:border-slate-800">
            {data.lastScreenedAt && (
              <p className="mb-1 text-[11px] text-slate-400">Last screened {formatDate(data.lastScreenedAt)}</p>
            )}
            <ListFreshness lists={data.lists} />
          </div>
        </>
      )}
    </section>
  );
}
