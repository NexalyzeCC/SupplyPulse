/**
 * The one list of risk categories (supplier_signals.type). It drives the AI
 * extraction prompt, signal validation, the database CHECK constraint
 * (migration 0013), alert emails and — through its mirror in
 * src/lib/risk-categories.ts — the screens. tests/risk-categories.test.ts
 * checks that all of them agree. Add a category here first.
 *
 * The keys financial / operational / legal / leadership / news predate this
 * list and keep their stored values; only their labels changed. "news" is the
 * fallback for a relevant signal that fits no other category.
 */

const RISK_CATEGORIES = [
  { key: "forced_labour",   label: "Forced labour",          icon: "⛓️",
    description: "forced, bonded, prison or state-imposed labour; withheld passports or wages; recruitment-fee debt; Xinjiang/UFLPA links" },
  { key: "child_labour",    label: "Child labour",           icon: "🧒",
    description: "workers under the legal working age, hazardous work by minors" },
  { key: "wages_hours",     label: "Wages and hours",        icon: "💵",
    description: "unpaid or late wages, below-minimum pay, excessive or forced overtime, strikes over pay" },
  { key: "health_safety",   label: "Health and safety",      icon: "⛑️",
    description: "workplace accidents, fires, building collapses, deaths or injuries, safety violations" },
  { key: "environment",     label: "Environment",            icon: "🌿",
    description: "pollution, illegal discharge, deforestation, environmental fines or permit breaches" },
  { key: "sanctions_trade", label: "Sanctions and trade",    icon: "🚫",
    description: "sanctions designations, export controls, import bans or detentions, customs fraud, anti-dumping duties" },
  { key: "financial",       label: "Financial distress",     icon: "📊",
    description: "insolvency, bankruptcy, debt default, heavy losses, credit downgrades, unpaid suppliers" },
  { key: "operational",     label: "Operational disruption", icon: "⚙️",
    description: "factory shutdowns, capacity loss, delivery failures, natural disasters, cyber attacks, quality recalls" },
  { key: "legal",           label: "Legal",                  icon: "⚖️",
    description: "lawsuits, regulatory investigations, fraud or corruption allegations, licence problems" },
  { key: "leadership",      label: "Leadership",             icon: "👥",
    description: "executive departures, ownership changes, management controversy or arrests" },
  { key: "news",            label: "Other news",             icon: "📰",
    description: "other material news about the supplier that fits none of the categories above" },
];

const RISK_CATEGORY_KEYS = RISK_CATEGORIES.map((c) => c.key);
const BY_KEY = new Map(RISK_CATEGORIES.map((c) => [c.key, c]));

function categoryLabel(key) {
  return BY_KEY.get(key)?.label ?? String(key ?? "Other news");
}

function categoryIcon(key) {
  return BY_KEY.get(key)?.icon ?? "🔍";
}

/**
 * The 5 searches a full scan runs, written to cover every category above.
 * Still 5 calls, so scan cost doesn't change.
 */
function riskQueries(name, country, category) {
  const geo = country ? ` ${country}` : "";
  const cat = category ? ` ${category}` : "";
  return [
    `${name}${geo} forced labour child labour worker rights violations`,
    `${name}${geo} unpaid wages overtime strike factory accident safety`,
    `${name} environmental violation pollution fine sanctions export ban customs detention`,
    `${name} financial distress bankruptcy debt default losses`,
    `${name}${cat} lawsuit investigation executive change shutdown supply disruption`,
  ];
}

module.exports = {
  RISK_CATEGORIES,
  RISK_CATEGORY_KEYS,
  categoryLabel,
  categoryIcon,
  riskQueries,
};
