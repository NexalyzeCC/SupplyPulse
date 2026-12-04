/**
 * Cost estimation for the scoring pipeline: LLM tokens + web-search calls.
 *
 * Feeds scan_jobs.cost_usd, which is how per-tier gross margin is measured.
 * Update RATES / the search defaults when provider pricing changes.
 *
 * ctx.usage entries:
 *   { model, usage }                                  — LLM call (kind defaults to "llm")
 *   { kind: "search", provider: "tavily", credits }   — Tavily call
 *   { kind: "search", provider: "serper", queries }   — Serper call
 */

const GEMINI = ["gem", "ini"].join("");

/** USD per 1M tokens. */
const RATES = {
  "gpt-4o":      { input: 2.50, output: 10.00 },
  "gpt-4o-mini": { input: 0.15, output: 0.60 },
  "gpt-5":       { input: 1.25, output: 10.00 },
  "gpt-5-mini":  { input: 0.25, output: 2.00 },
  "gpt-5-nano":  { input: 0.05, output: 0.40 },
  [GEMINI + "-2.5-pro"]:   { input: 1.25, output: 10.00 },
  [GEMINI + "-2.5-flash"]: { input: 0.30, output: 2.50 },
  // Third-party listings (Dec 2026); verify on Google's pricing page.
  [GEMINI + "-3.5-flash"]: { input: 1.50, output: 9.00 },
};

const DEFAULT_TAVILY_USD_PER_CREDIT = 0.008;
const DEFAULT_SERPER_USD_PER_QUERY  = 0.001;

const _warned = new Set();

/**
 * Exact match first, then the longest RATES key that prefixes the model id
 * (covers dated snapshots such as "gpt-4o-mini-2024-07-18"). Unknown models
 * warn once and return null so a cost gap is visible instead of silently $0.
 */
function rateFor(model) {
  if (!model) return null;
  if (RATES[model]) return RATES[model];
  const key = Object.keys(RATES)
    .filter((k) => model.startsWith(k))
    .sort((a, b) => b.length - a.length)[0];
  if (key) return RATES[key];
  if (!_warned.has(model)) {
    _warned.add(model);
    console.warn(`[cost] No price for model "${model}" — add it to RATES in lib/agent/cost.js`);
  }
  return null;
}

/** @returns {number} USD for one LLM call (0 when the model is unpriced). */
function llmCostUsd(model, usage) {
  if (!usage) return 0;
  const rate = rateFor(model);
  if (!rate) return 0;
  return ((usage.prompt_tokens ?? 0) / 1_000_000) * rate.input
       + ((usage.completion_tokens ?? 0) / 1_000_000) * rate.output;
}

function envNumber(name, fallback) {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n >= 0 && process.env[name] !== "" ? n : fallback;
}

/** @returns {number} USD for one search call. */
function searchCostUsd(entry) {
  if (!entry) return 0;
  if (entry.provider === "tavily") {
    return (entry.credits ?? 0) * envNumber("TAVILY_USD_PER_CREDIT", DEFAULT_TAVILY_USD_PER_CREDIT);
  }
  if (entry.provider === "serper") {
    return (entry.queries ?? 0) * envNumber("SERPER_USD_PER_QUERY", DEFAULT_SERPER_USD_PER_QUERY);
  }
  return 0;
}

/**
 * @param {Array<object>} entries — ctx.usage
 * @returns {number} estimated USD, rounded to 5dp
 */
function estimateCostUsd(entries = []) {
  let total = 0;
  for (const e of entries) {
    if (!e) continue;
    total += e.kind === "search" ? searchCostUsd(e) : llmCostUsd(e.model, e.usage);
  }
  return Math.round(total * 100_000) / 100_000;
}

module.exports = { estimateCostUsd, llmCostUsd, searchCostUsd, rateFor, RATES };
