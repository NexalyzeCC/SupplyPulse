/**
 * Pure helpers for the score digest (used by send-digest.js and
 * email-preferences.js). No I/O, so they are unit-tested directly.
 */

const { appUrl } = require("./email-layout");
const { signToken } = require("./email");

const DIGEST_OPTIONS = new Set(["off", "weekly", "daily"]);
const DEFAULT_DIGEST = "weekly";
const PAID_TIERS = new Set(["pro", "enterprise"]);
const UNSUBSCRIBE_TTL_SECONDS = 365 * 24 * 60 * 60; // links in old emails keep working
const DAY_MS = 24 * 60 * 60 * 1000;

/** Daily digests follow daily scans, so they're a paid-plan feature. */
function dailyAllowed(effectiveTier) {
  return PAID_TIERS.has(effectiveTier);
}

/**
 * What the user actually gets: their preference (default weekly), with
 * "daily" falling back to weekly on the free plan.
 * @returns {"off"|"weekly"|"daily"}
 */
function digestFrequency(preference, effectiveTier) {
  const pref = DIGEST_OPTIONS.has(preference) ? preference : DEFAULT_DIGEST;
  if (pref === "daily" && !dailyAllowed(effectiveTier)) return "weekly";
  return pref;
}

/** Weekly digests go out on Mondays (UTC), matching free-plan scans. */
function isDigestDue(frequency, now = new Date()) {
  if (frequency === "daily") return true;
  if (frequency === "weekly") return now.getUTCDay() === 1;
  return false;
}

/** Start of the period a digest covers: 1 day back for daily, 7 for weekly. */
function periodStart(frequency, now = new Date()) {
  return new Date(now.getTime() - (frequency === "daily" ? 1 : 7) * DAY_MS);
}

/**
 * One row per supplier: latest score, change since the period start, and
 * direction. Sorted riskiest first; suppliers never scored go last.
 *
 * @param {Array<{ id: string, name: string }>} suppliers
 * @param {Array<{ supplier_id: string, score: number, direction: string, created_at: string }>} scores
 *   any order; may include scores from before the period (used as baseline)
 * @param {Date} start
 * @returns {Array<{ name: string, score: number|null, change: number|null, direction: string|null }>}
 */
function summarizeSuppliers(suppliers, scores, start) {
  const startMs = start.getTime();
  const bySupplier = new Map();
  for (const s of scores ?? []) {
    if (!bySupplier.has(s.supplier_id)) bySupplier.set(s.supplier_id, []);
    bySupplier.get(s.supplier_id).push(s);
  }

  const rows = (suppliers ?? []).map((sup) => {
    const list = (bySupplier.get(sup.id) ?? [])
      .slice()
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)); // newest first
    const latest = list[0];
    if (!latest) return { name: sup.name, score: null, change: null, direction: null };

    // Baseline = newest score taken at or before the period start.
    const baseline = list.find((s) => Date.parse(s.created_at) <= startMs);
    const change = baseline && baseline !== latest ? latest.score - baseline.score : null;
    return { name: sup.name, score: latest.score, change, direction: latest.direction ?? null };
  });

  return rows.sort((a, b) => {
    if (a.score == null && b.score == null) return a.name.localeCompare(b.name);
    if (a.score == null) return 1;
    if (b.score == null) return -1;
    return a.score - b.score;
  });
}

/**
 * Signed, long-lived link that turns one kind of email off without logging in:
 * "digest" (the score digest) or "report" (the monthly report email).
 */
function unsubscribeUrl(userId, kind = "digest") {
  const data = kind === "report" ? { u: userId, k: "report" } : { u: userId };
  const token = signToken("unsubscribe", data, UNSUBSCRIBE_TTL_SECONDS);
  return `${appUrl()}/api/email-unsubscribe?token=${encodeURIComponent(token)}`;
}

/** RFC 8058 one-click unsubscribe headers (Gmail/Yahoo show a native button). */
function unsubscribeHeaders(url) {
  return {
    "List-Unsubscribe": `<${url}>`,
    "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
  };
}

module.exports = {
  DIGEST_OPTIONS,
  DEFAULT_DIGEST,
  dailyAllowed,
  digestFrequency,
  isDigestDue,
  periodStart,
  summarizeSuppliers,
  unsubscribeUrl,
  unsubscribeHeaders,
};
