/**
 * loop.js — agent orchestrator for SupplyPulse.
 *
 * Two modes (see scan-mode.js for when each runs):
 *
 *   full — the scoring pipeline:
 *     1. Idempotency check  — skip if a score was already created today
 *     2. Search             — 5 targeted queries in parallel
 *     3. Extract signals    — fast model parses results into structured signals
 *     4. Synthesize score   — smart model derives score, direction, summary, recommendations
 *     5. Persist            — writes supplier_scores + supplier_signals rows
 *     6. Alert              — email / Slack if the score crosses the threshold
 *
 *   light — a cheap daily news check:
 *     1. Skip if already checked or scored today
 *     2. One recent-news search
 *     3. Drop URLs already stored for this supplier — nothing new means no LLM call
 *     4. Extract signals from the unseen results (fast model)
 *     5. A new material signal escalates to the full pipeline in the same job;
 *        otherwise only suppliers.last_checked_at is updated (no score row)
 *
 * Returns: { status: "complete"|"skipped", outcome: "scored"|"checked"|"skipped",
 *            mode, scoreId?, score?, direction?, costUsd }
 * On failure the thrown error carries costUsd so retries still count spend.
 */

const crypto = require("crypto");
const { createClient } = require("@supabase/supabase-js");
const { webSearch }       = require("./tools/webSearch");
const { extractSignals }  = require("./tools/extractSignals");
const { synthesizeScore } = require("./tools/synthesizeScore");
const { persistScore }    = require("./tools/persistScore");
const { sendAlert }       = require("./tools/sendAlert");
const { logEvent }        = require("../logger");
const { sanitizeText, sanitizeSupplierName } = require("../sanitize");
const { estimateCostUsd } = require("./cost");
const { normalizeUrl, lightQuery, shouldEscalate, sameUtcDay } = require("./scan-mode");

/** How far back a light check looks for URLs it has already seen. */
const KNOWN_URL_LOOKBACK_DAYS = 60;

// ─── Supabase (service role for reads the anon key can't do) ─────────────────

function getServiceClient() {
  return createClient(
    process.env.SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    { auth: { persistSession: false } },
  );
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Generates 5 targeted search queries for a supplier.
 * No LLM needed — deterministic for v1.
 * @param {string} name     — sanitised supplier name
 * @param {string} country  — e.g. "China" or null
 * @param {string} category — e.g. "Electronics" or null
 * @returns {string[]}
 */
function generateQueries(name, country, category) {
  const geo = country  ? ` ${country}` : "";
  const cat = category ? ` ${category}` : "";
  return [
    `${name} financial risk bankruptcy 2025 2026`,
    `${name}${geo} supply chain disruption news`,
    `${name} legal regulatory investigation lawsuit`,
    `${name}${cat} operational issues factory shutdown`,
    `${name} leadership management controversy`,
  ];
}

/**
 * Returns the score row created today (UTC) for this supplier, if any.
 * Used to avoid double-billing the AI APIs on repeat calls.
 */
async function checkTodayIdempotency(supabase, supplierId) {
  const todayStart = new Date();
  todayStart.setUTCHours(0, 0, 0, 0);

  const { data, error } = await supabase
    .from("supplier_scores")
    .select("id, score, direction")
    .eq("supplier_id", supplierId)
    .gte("created_at", todayStart.toISOString())
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    console.warn("[loop] Idempotency check error (non-fatal):", error.message);
    return { exists: false };
  }

  if (data) {
    return { exists: true, scoreId: data.id, score: data.score, direction: data.direction };
  }

  return { exists: false };
}

/**
 * Fetches the full supplier row including alert config and user_id.
 * Throws if supplier is not found or the DB call fails.
 */
async function fetchSupplier(supabase, supplierId) {
  const { data, error } = await supabase
    .from("suppliers")
    .select("id, name, country, category, criticality, alert_threshold, slack_webhook, user_id, last_checked_at")
    .eq("id", supplierId)
    .single();

  if (error || !data) {
    throw new Error(`[loop] Supplier not found: ${supplierId} — ${error?.message}`);
  }

  return data;
}

/** Normalised source URLs stored for this supplier in the lookback window. */
async function fetchKnownUrls(supabase, supplierId) {
  const since = new Date(Date.now() - KNOWN_URL_LOOKBACK_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const { data, error } = await supabase
    .from("supplier_signals")
    .select("source_url")
    .eq("supplier_id", supplierId)
    .gte("created_at", since)
    .not("source_url", "is", null)
    .limit(1000);

  if (error) throw error;
  return new Set((data ?? []).map((r) => normalizeUrl(r.source_url)).filter(Boolean));
}

async function markChecked(supabase, supplierId) {
  const { error } = await supabase
    .from("suppliers")
    .update({ last_checked_at: new Date().toISOString() })
    .eq("id", supplierId);
  if (error) throw error;
}

/** Sanitised name/country/category for queries and prompts. */
function sanitizedInputs(supplier, opts) {
  // Use caller-supplied values if provided, otherwise the DB row. Sanitize
  // every external string before it touches a search query or prompt.
  const rawName  = opts.supplierName ?? supplier.name;
  return {
    name:     sanitizeSupplierName(rawName),
    country:  opts.country  != null ? sanitizeText(opts.country,  80) :
              supplier.country != null ? sanitizeText(supplier.country, 80) : null,
    category: opts.category != null ? sanitizeText(opts.category, 80) :
              supplier.category != null ? sanitizeText(supplier.category, 80) : null,
  };
}

// ─── Full pipeline (steps 2–6) ────────────────────────────────────────────────

/**
 * @param {object} supplier
 * @param {{ name:string, country:string|null, category:string|null }} inputs
 * @param {object} ctx
 * @param {Array} [extraResults] — results a light check already fetched
 */
async function runFullPipeline(supplier, inputs, ctx, extraResults = []) {
  const { name, country, category } = inputs;

  // ── Step 2: Parallel web searches ──────────────────────────────────────────
  const queries = generateQueries(name, country, category);
  console.log(`[loop] Running ${queries.length} parallel searches`);

  const searchResults = await Promise.allSettled(queries.map((q) => webSearch(q, ctx)));

  const seen = new Set();
  const allResults = [...extraResults, ...searchResults.flatMap((r, i) => {
    if (r.status === "fulfilled") return r.value;
    console.warn(`[loop] Query ${i} failed: ${r.reason?.message}`);
    return [];
  })].filter((r) => {
    const key = normalizeUrl(r.url) ?? r.title;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  console.log(`[loop] Retrieved ${allResults.length} unique results`);

  // ── Step 3: Extract signals ────────────────────────────────────────────────
  const signals = await extractSignals(name, allResults, ctx);
  console.log(`[loop] Extracted ${signals.length} signals`);

  // ── Step 4: Synthesize score ───────────────────────────────────────────────
  const scoreResult = await synthesizeScore(
    signals,
    {
      name:        supplier.name,
      country:     supplier.country,
      category:    supplier.category,
      criticality: supplier.criticality,
    },
    ctx,
  );

  // ── Step 5: Persist score + signals ────────────────────────────────────────
  const { scoreId } = await persistScore(supplier.id, scoreResult, signals, ctx);
  console.log(`[loop] Persisted score ${scoreResult.score} (id: ${scoreId})`);

  // ── Step 6: Alert if needed ────────────────────────────────────────────────
  const alertResult = await sendAlert(supplier, scoreResult, scoreId, signals);
  if (alertResult.alerted) {
    console.log(`[loop] Alert sent via: ${alertResult.channels.join(", ")}`);
  }

  return { scoreId, score: scoreResult.score, direction: scoreResult.direction };
}

// ─── Main export ──────────────────────────────────────────────────────────────

/**
 * @param {string} supplierId
 * @param {{
 *   mode?:         "full" | "light",
 *   supplierName?: string,
 *   country?:      string,
 *   category?:     string,
 *   forceRefresh?: boolean  — bypass today's idempotency guard (full mode)
 * }} opts
 */
async function runAgentLoop(supplierId, opts = {}) {
  const { forceRefresh = false } = opts;
  const mode = opts.mode === "light" ? "light" : "full";
  const supabase = getServiceClient();

  // ── Run identity + timing for structured logs ────────────────────────────────
  const runId   = crypto.randomUUID();
  const startMs = Date.now();
  const ctx = { runId, supplierId, usage: [] };

  logEvent("agent_run_start", { run_id: runId, supplier_id: supplierId, mode });

  const finish = (result) => {
    const costUsd = estimateCostUsd(ctx.usage);
    logEvent("agent_run_end", {
      run_id:      runId,
      supplier_id: supplierId,
      mode,
      status:      result.status,
      outcome:     result.outcome,
      score:       result.score ?? null,
      cost_usd:    costUsd,
      duration_ms: Date.now() - startMs,
    });
    return { ...result, mode, costUsd };
  };

  try {
    // ── Step 0: Fetch supplier profile ────────────────────────────────────────
    const supplier = await fetchSupplier(supabase, supplierId);
    console.log(`[loop] Starting ${mode} run for supplier: ${supplier.name} (${supplierId})`);

    // ── Step 1: Idempotency guard ─────────────────────────────────────────────
    if (!forceRefresh) {
      const cached = await checkTodayIdempotency(supabase, supplierId);
      if (cached.exists) {
        console.log(`[loop] Score already exists today — skipping (scoreId: ${cached.scoreId})`);
        return finish({
          status:    "skipped",
          outcome:   "skipped",
          scoreId:   cached.scoreId,
          score:     cached.score,
          direction: cached.direction,
        });
      }
    }

    const inputs = sanitizedInputs(supplier, opts);

    if (mode === "light") {
      if (sameUtcDay(supplier.last_checked_at, new Date())) {
        return finish({ status: "skipped", outcome: "skipped" });
      }

      const results = await webSearch(lightQuery(inputs.name), ctx, {
        topic:      "news",
        timeRange:  "week",
        maxResults: 5,
      });
      const knownUrls = await fetchKnownUrls(supabase, supplierId);
      const fresh = results.filter((r) => {
        const u = normalizeUrl(r.url);
        return u && !knownUrls.has(u);
      });

      if (fresh.length === 0) {
        await markChecked(supabase, supplierId);
        console.log("[loop] Light check: nothing new");
        return finish({ status: "complete", outcome: "checked" });
      }

      const signals = await extractSignals(inputs.name, fresh, ctx);
      if (!shouldEscalate(signals, knownUrls)) {
        await markChecked(supabase, supplierId);
        console.log(`[loop] Light check: ${fresh.length} new results, nothing material`);
        return finish({ status: "complete", outcome: "checked" });
      }

      console.log("[loop] Light check found a material new signal — escalating to full scan");
      const scored = await runFullPipeline(supplier, inputs, ctx, fresh);
      return finish({ status: "complete", outcome: "scored", ...scored });
    }

    const scored = await runFullPipeline(supplier, inputs, ctx);
    return finish({ status: "complete", outcome: "scored", ...scored });
  } catch (err) {
    const costUsd = estimateCostUsd(ctx.usage);
    logEvent("agent_run_end", {
      run_id:      runId,
      supplier_id: supplierId,
      mode,
      status:      "failed",
      error:       err.message,
      cost_usd:    costUsd,
      duration_ms: Date.now() - startMs,
    });
    // Spend still happened; the worker records it on the job.
    if (err && typeof err === "object") err.costUsd = costUsd;
    throw err;
  }
}

module.exports = { runAgentLoop, generateQueries };
