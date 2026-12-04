"use client";

import { createClient } from "@/lib/supabase/client";
import { apiUrl } from "@/lib/api";

/**
 * fetch() a Netlify function with the user's Bearer token. Returns the parsed
 * JSON body and status; never throws for HTTP errors (check `ok`).
 */
export async function callFunction<T>(
  fn: string,
  init: { method?: string; body?: unknown; query?: Record<string, string> } = {},
): Promise<{ ok: boolean; status: number; data: T & { error?: string; message?: string } }> {
  const supabase = createClient();
  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.access_token) {
    return { ok: false, status: 401, data: { error: "Please sign in again." } as T & { error: string } };
  }
  const res = await fetch(apiUrl(fn, init.query), {
    method: init.method ?? "GET",
    headers: {
      Authorization: `Bearer ${session.access_token}`,
      ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string; message?: string };
  return { ok: res.ok, status: res.status, data };
}

/** Last name typed into an action form, so people don't retype it. */
export function rememberedActorName(fallback: string): string {
  if (typeof window === "undefined") return fallback;
  return window.localStorage.getItem("sp:actor-name") || fallback;
}

export function rememberActorName(name: string) {
  if (typeof window !== "undefined") window.localStorage.setItem("sp:actor-name", name);
}

/** Lets panels refresh each other (e.g. a screening decision adds an Activity row). */
export const ACTIONS_CHANGED_EVENT = "sp:actions-changed";
