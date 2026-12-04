/** Shapes returned by netlify/functions/screening.js and actions.js. */

export interface WatchlistStatus {
  id:             string;
  name:           string;
  publisher:      string;
  source_url:     string;
  entry_count:    number;
  last_synced_at: string | null;
  last_error:     string | null;
}

export interface ScreeningMatch {
  id:                string;
  supplier_id:       string;
  list_id:           string;
  entry_external_id: string;
  entry_name:        string;
  matched_name:      string;
  entry_programs:    string[];
  entry_countries:   string[];
  score:             number;
  status:            "pending" | "confirmed" | "dismissed";
  first_seen_at:     string;
  last_seen_at:      string;
  reviewed_at:       string | null;
  reviewed_by:       string | null;
  review_note:       string | null;
  supplier_name?:    string | null;
  supplier_country?: string | null;
}

export interface SupplierAction {
  id:            string;
  supplier_id:   string | null;
  supplier_name: string;
  subject_type:  "signal" | "screening_match" | "supplier";
  subject_id:    string | null;
  subject_label: string | null;
  action:        string;
  note:          string | null;
  actor_name:    string;
  created_at:    string;
}

/** Mirror of USER_ACTIONS / ACTION_LABELS in netlify/functions/lib/actions.js. */
export const USER_ACTIONS = ["reviewed", "no_action", "action_taken", "escalated", "resolved"] as const;
export type UserAction = (typeof USER_ACTIONS)[number];

export const ACTION_LABELS: Record<string, string> = {
  reviewed:        "Reviewed",
  no_action:       "No action needed",
  action_taken:    "Action taken",
  escalated:       "Escalated",
  resolved:        "Resolved",
  match_confirmed: "Watchlist match confirmed",
  match_dismissed: "Watchlist match dismissed",
};

export const MATCH_DISCLAIMER = "Potential name match, not a determination.";

/** "today", "3 days ago" — for list freshness. */
export function freshness(iso: string | null): string {
  if (!iso) return "not yet downloaded";
  const days = Math.floor((Date.now() - Date.parse(iso)) / 86_400_000);
  if (days <= 0) return "updated today";
  if (days === 1) return "updated yesterday";
  return `updated ${days} days ago`;
}
