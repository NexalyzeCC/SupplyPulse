/**
 * webSearch — fetch risk-relevant web results for a query string.
 *
 * Primary:  Tavily Search API  (TAVILY_API_KEY)
 * Fallback: Serper.dev         (SERPER_API_KEY)  — used when Tavily fails or
 *           returns an empty results array.
 *
 * Returns: Array<{ title, url, content, publishedDate }>
 */

const { logTool } = require("../../logger");

const TIMEOUT_MS = 8_000;
const MAX_RETRIES = 1;

// ─── Shared fetch with timeout ────────────────────────────────────────────────

async function fetchWithTimeout(url, options) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    return res;
  } finally {
    clearTimeout(timer);
  }
}

// ─── Tavily ───────────────────────────────────────────────────────────────────

const TAVILY_DEPTHS = new Set(["basic", "advanced", "fast", "ultra-fast"]);
const TAVILY_TOPICS = new Set(["general", "news", "finance"]);
const TIME_RANGES   = new Set(["day", "week", "month", "year"]);

/** "basic" (1 credit) unless TAVILY_SEARCH_DEPTH says otherwise. */
function searchDepth(depth) {
  const d = (depth ?? process.env.TAVILY_SEARCH_DEPTH ?? "basic").toLowerCase();
  return TAVILY_DEPTHS.has(d) ? d : "basic";
}

/**
 * Builds the Tavily request body (minus the API key). Pure, for tests.
 * @param {string} query
 * @param {{ depth?:string, topic?:string, timeRange?:string, maxResults?:number }} [opts]
 */
function buildTavilyBody(query, opts = {}) {
  const body = {
    query,
    search_depth:           searchDepth(opts.depth),
    max_results:            opts.maxResults ?? 5,
    // Without this Tavily omits published_date for general searches, and the
    // extraction prompt sees every result as date="unknown".
    include_published_date: true,
  };
  if (opts.topic && TAVILY_TOPICS.has(opts.topic)) body.topic = opts.topic;
  if (opts.timeRange && TIME_RANGES.has(opts.timeRange)) body.time_range = opts.timeRange;
  return body;
}

function creditsFor(depth) {
  return depth === "advanced" ? 2 : 1;
}

async function searchTavily(query, opts, ctx) {
  const body = buildTavilyBody(query, opts);
  const res = await fetchWithTimeout("https://api.tavily.com/search", {
    method:  "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ api_key: process.env.TAVILY_API_KEY, ...body }),
  });

  if (!res.ok) {
    throw new Error(`Tavily HTTP ${res.status}`);
  }

  const data = await res.json();
  // A 200 is billed even when it returns nothing.
  if (Array.isArray(ctx.usage)) {
    ctx.usage.push({
      kind:     "search",
      provider: "tavily",
      credits:  data.usage?.credits ?? creditsFor(body.search_depth),
    });
  }
  const results = data.results ?? [];

  return results.map((r) => ({
    title:         r.title       ?? "",
    url:           r.url         ?? "",
    content:       r.content     ?? "",
    publishedDate: r.published_date ?? null,
  }));
}

// ─── Serper.dev (fallback) ────────────────────────────────────────────────────

const SERPER_TBS = { day: "qdr:d", week: "qdr:w", month: "qdr:m", year: "qdr:y" };

async function searchSerper(query, opts, ctx) {
  const payload = { q: query, num: opts.maxResults ?? 5 };
  if (opts.timeRange && SERPER_TBS[opts.timeRange]) payload.tbs = SERPER_TBS[opts.timeRange];
  const endpoint = opts.topic === "news"
    ? "https://google.serper.dev/news"
    : "https://google.serper.dev/search";

  const res = await fetchWithTimeout(endpoint, {
    method:  "POST",
    headers: {
      "Content-Type": "application/json",
      "X-API-KEY":    process.env.SERPER_API_KEY ?? "",
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    throw new Error(`Serper HTTP ${res.status}`);
  }

  if (Array.isArray(ctx.usage)) {
    ctx.usage.push({ kind: "search", provider: "serper", queries: 1 });
  }

  const data = await res.json();
  if (opts.topic === "news") {
    return (data.news ?? []).map((r) => ({
      title:         r.title   ?? "",
      url:           r.link    ?? "",
      content:       r.snippet ?? "",
      publishedDate: r.date    ?? null,
    }));
  }
  const organic = data.organic ?? [];

  return organic.map((r) => ({
    title:         r.title   ?? "",
    url:           r.link    ?? "",
    content:       r.snippet ?? "",
    publishedDate: r.date    ?? null,
  }));
}

// ─── Public: search with retry + fallback ─────────────────────────────────────

/**
 * @param {string} query
 * @param {{ runId?:string, supplierId?:string, usage?:Array }} [ctx]
 * @param {{ depth?:string, topic?:"general"|"news"|"finance", timeRange?:"day"|"week"|"month"|"year", maxResults?:number }} [opts]
 * @returns {Promise<Array<{ title: string, url: string, content: string, publishedDate: string|null }>>}
 */
async function webSearch(query, ctx = {}, opts = {}) {
  const { runId, supplierId } = ctx;
  const t0 = Date.now();
  let lastError;

  // Try Tavily (with 1 retry)
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    try {
      const results = await searchTavily(query, opts, ctx);
      if (results.length > 0) {
        logTool({
          tool:      "webSearch",
          step:      "search",
          supplierId,
          runId,
          latencyMs: Date.now() - t0,
          success:   true,
        });
        return results;
      }
      // Empty results — fall through to Serper
      break;
    } catch (err) {
      lastError = err;
      if (attempt < MAX_RETRIES) {
        await new Promise((r) => setTimeout(r, 500)); // brief back-off
      }
    }
  }

  // Serper fallback (only if API key is configured)
  if (process.env.SERPER_API_KEY) {
    try {
      const results = await searchSerper(query, opts, ctx);
      if (results.length > 0) {
        logTool({
          tool:      "webSearch",
          step:      "search",
          supplierId,
          runId,
          latencyMs: Date.now() - t0,
          success:   true,
        });
        return results;
      }
    } catch (err) {
      lastError = err;
      console.warn("[webSearch] Serper fallback failed:", err.message);
    }
  }

  // Both providers exhausted — return empty rather than throwing (preserves
  // graceful degradation; loop.js can still proceed with fewer signals).
  console.warn("[webSearch] All providers returned empty for query:", query, lastError?.message);
  logTool({
    tool:      "webSearch",
    step:      "search",
    supplierId,
    runId,
    latencyMs: Date.now() - t0,
    success:   false,
    error:     lastError?.message || "no results from any provider",
  });
  return [];
}

module.exports = { webSearch, buildTavilyBody };
