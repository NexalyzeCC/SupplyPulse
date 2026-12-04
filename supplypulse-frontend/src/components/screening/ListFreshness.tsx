import { freshness, type WatchlistStatus } from "@/lib/screening";

/** "Lists checked" footer: each list, its size and how fresh it is. */
export default function ListFreshness({ lists }: { lists: WatchlistStatus[] }) {
  if (lists.length === 0) return null;
  return (
    <ul className="space-y-1 text-[11px] text-slate-500 dark:text-slate-400">
      {lists.map((l) => (
        <li key={l.id}>
          <a href={l.source_url} target="_blank" rel="noopener noreferrer" className="font-medium hover:underline">
            {l.name}
          </a>{" "}
          · {l.entry_count.toLocaleString()} entities · {freshness(l.last_synced_at)}
          {l.last_error && <span className="text-amber-600 dark:text-amber-400"> · last update refused</span>}
        </li>
      ))}
    </ul>
  );
}
