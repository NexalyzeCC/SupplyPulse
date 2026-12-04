"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Loader2, Newspaper } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { apiUrl } from "@/lib/api";

type Digest = "off" | "weekly" | "daily";

interface Prefs {
  digest: Digest;
  dailyAllowed: boolean;
  monthlyReport: boolean;
}

async function authHeaders(): Promise<HeadersInit | null> {
  const supabase = createClient();
  const { data: { session } } = await supabase.auth.getSession();
  const token = session?.access_token;
  return token ? { Authorization: `Bearer ${token}` } : null;
}

export default function DigestSection() {
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const headers = await authHeaders();
      if (!headers) return;
      try {
        const res = await fetch(apiUrl("email-preferences"), { headers });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as Prefs;
        if (!cancelled) setPrefs(data);
      } catch (err) {
        if (!cancelled) {
          toast.error("Could not load digest settings", {
            description: err instanceof Error ? err.message : "Network error.",
          });
        }
      }
    })();
    return () => { cancelled = true; };
  }, []);

  async function save(patch: Partial<Pick<Prefs, "digest" | "monthlyReport">>, done: string) {
    if (!prefs) return;
    const headers = await authHeaders();
    if (!headers) return;

    const previous = prefs;
    setPrefs({ ...prefs, ...patch }); // optimistic
    setSaving(true);
    try {
      const res = await fetch(apiUrl("email-preferences"), {
        method: "PUT",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const data = (await res.json().catch(() => ({}))) as Partial<Prefs> & { error?: string };
      if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
      toast.success(done);
    } catch (err) {
      setPrefs(previous);
      toast.error("Could not save email setting", {
        description: err instanceof Error ? err.message : "Network error.",
      });
    } finally {
      setSaving(false);
    }
  }

  function change(digest: Digest) {
    if (!prefs || digest === prefs.digest) return;
    void save({ digest }, digest === "off" ? "Digest turned off" : `You'll get a ${digest} digest`);
  }

  function toggleReport(monthlyReport: boolean) {
    void save(
      { monthlyReport },
      monthlyReport ? "You'll get the monthly report email" : "Monthly report email turned off",
    );
  }

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900/50">
      <div className="mb-4 flex items-center gap-2">
        <Newspaper className="h-4 w-4 text-slate-500 dark:text-slate-400" />
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Email summaries
        </h2>
      </div>

      <p className="mb-4 text-xs text-slate-500 dark:text-slate-400">
        A summary of every supplier&apos;s score and change, sent to your account
        email. Alerts are separate and always on for your alert destinations.
      </p>

      {!prefs ? (
        <div className="flex items-center gap-2 text-sm text-slate-400">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading…
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor="digest-frequency" className="text-sm text-slate-700 dark:text-slate-300">
            Send me a digest
          </label>
          <select
            id="digest-frequency"
            value={prefs.digest}
            disabled={saving}
            onChange={(e) => change(e.target.value as Digest)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            <option value="weekly">Weekly (Mondays)</option>
            <option value="daily" disabled={!prefs.dailyAllowed}>
              {prefs.dailyAllowed ? "Daily" : "Daily (Teams & Business plans)"}
            </option>
            <option value="off">Off</option>
          </select>
          {saving && <Loader2 className="h-4 w-4 animate-spin text-slate-400" />}
          <label className="flex w-full items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={prefs.monthlyReport}
              disabled={saving}
              onChange={(e) => toggleReport(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300"
            />
            Email me the monthly due-diligence report (on the 1st of each month)
          </label>
        </div>
      )}
    </section>
  );
}
