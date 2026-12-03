export interface Supplier {
  id: string;
  user_id: string;
  name: string;
  country: string | null;
  category: string | null;
  criticality: "low" | "medium" | "high" | "critical";
  alert_threshold: number;
  slack_webhook: string | null;
  created_at: string;
  /** Set by trigger when a score row is written (migration 0009). */
  last_scored_at?: string | null;
  /** Last time a scan ran, including light checks that wrote no score. */
  last_checked_at?: string | null;
}

export interface SupplierScore {
  id: string;
  supplier_id: string;
  score: number;
  direction: "improving" | "stable" | "deteriorating";
  summary: string | null;
  recommendations: Recommendation[] | null;
  created_at: string;
}

export interface Signal {
  id: string;
  supplier_id: string;
  score_id: string;
  type: "news" | "legal" | "financial" | "leadership" | "operational";
  severity: "low" | "medium" | "high" | "critical";
  summary: string;
  source_url: string | null;
  source_title: string | null;
  signal_date: string | null;
  confidence: number;
  created_at: string;
}

export interface Recommendation {
  priority: number;
  action: string;
  rationale: string;
}

/** Supplier row joined with its single most-recent score (null if never scanned). */
export type SupplierWithScore = Supplier & {
  latestScore: SupplierScore | null;
};

export interface AlertLogEntry {
  id: string;
  supplier_id: string;
  score_id: string;
  score: number | null;
  channels: ("email" | "slack")[];
  sent_at: string;
  supplier?: Supplier;
  score_row?: SupplierScore;
}

