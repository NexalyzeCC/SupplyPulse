/**
 * scan-mode — pure decisions for the two scan modes. No I/O; unit-tested.
 *
 *   full  — 5 targeted searches → extraction → synthesis → new score row.
 *           ≈ $0.045. Weekly per paid supplier, on a staggered weekday.
 *   light — 1 recent-news search; LLM only when there are unseen URLs;
 *           escalates to full when a new material signal appears.
 *           ≈ $0.008. Every other day for paid suppliers.
 *
 * Free (starter) keeps its single weekly full scan on Mondays.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

/** Full re-score at least this often for paid plans, whatever the weekday. */
const MAX_FULL_AGE_MS = 8 * DAY_MS;
/** Don't re-run a full scan on the stagger day if one ran very recently. */
const MIN_FULL_GAP_MS = 2 * DAY_MS;

const PAID_TIERS = new Set(["pro", "enterprise"]);
const MATERIAL_SEVERITIES = new Set(["medium", "high", "critical"]);
const SEVERE = new Set(["high", "critical"]);
const MIN_ESCALATION_CONFIDENCE = 50;

/**
 * Spreads weekly full scans across the week so they don't all land on one
 * day. Deterministic per supplier.
 * @param {string} supplierId — uuid
 * @returns {number} 0 (Sun) … 6 (Sat)
 */
function staggerDay(supplierId) {
  const hex = String(supplierId ?? "").replace(/-/g, "").slice(0, 8);
  const n = parseInt(hex, 16);
  return Number.isFinite(n) ? n % 7 : 0;
}

/**
 * @param {{ tier:string, supplierId:string, lastScoredAt:string|null, now:Date, lightEnabled?:boolean }} input
 * @returns {"full" | "light" | null} null = don't scan today
 */
function pickScanMode({ tier, supplierId, lastScoredAt, now, lightEnabled = true }) {
  const age = lastScoredAt ? now.getTime() - Date.parse(lastScoredAt) : Infinity;

  if (!PAID_TIERS.has(tier)) {
    // Free: weekly full scan on Mondays (UTC). The 2-day guard avoids a
    // second full scan when a manual first scan happened over the weekend.
    if (now.getUTCDay() !== 1) return null;
    return age >= MIN_FULL_GAP_MS ? "full" : null;
  }

  if (!lightEnabled) return "full";          // rollback switch: old daily-full behaviour
  if (age >= MAX_FULL_AGE_MS) return "full"; // never scored, or overdue
  if (now.getUTCDay() === staggerDay(supplierId) && age >= MIN_FULL_GAP_MS) return "full";
  return "light";
}

/**
 * Canonical form for comparing article URLs across scans.
 * @param {string|null|undefined} url
 * @returns {string|null}
 */
function normalizeUrl(url) {
  if (!url || typeof url !== "string") return null;
  try {
    const u = new URL(url.trim());
    const host = u.hostname.toLowerCase().replace(/^www\./, "");
    const path = u.pathname.replace(/\/+$/, "");
    return `${host}${path}`;
  } catch {
    return url.trim().toLowerCase() || null;
  }
}

/** The single news query a light check runs. Name is pre-sanitised. */
function lightQuery(name) {
  return `"${name}"`;
}

/**
 * True when a light check found something worth a full re-score: a new
 * (unseen URL) signal of medium+ severity with reasonable confidence.
 * Signals without a URL only count when severe.
 * @param {Array<{ severity:string, confidence?:number, source_url?:string|null }>} signals
 * @param {Set<string>} knownUrls — normalised URLs already stored for the supplier
 */
function shouldEscalate(signals, knownUrls = new Set()) {
  return (signals ?? []).some((s) => {
    if (!MATERIAL_SEVERITIES.has(s.severity)) return false;
    if ((s.confidence ?? 0) < MIN_ESCALATION_CONFIDENCE) return false;
    const url = normalizeUrl(s.source_url);
    if (!url) return SEVERE.has(s.severity);
    return !knownUrls.has(url);
  });
}

/** True when both instants fall on the same UTC calendar day. */
function sameUtcDay(a, b) {
  if (!a || !b) return false;
  const x = new Date(a), y = new Date(b);
  return x.getUTCFullYear() === y.getUTCFullYear()
      && x.getUTCMonth() === y.getUTCMonth()
      && x.getUTCDate() === y.getUTCDate();
}

module.exports = {
  staggerDay,
  pickScanMode,
  normalizeUrl,
  lightQuery,
  shouldEscalate,
  sameUtcDay,
  MAX_FULL_AGE_MS,
  MIN_FULL_GAP_MS,
};
