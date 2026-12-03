#!/usr/bin/env node
/**
 * compare-models — check a cheaper synthesis model against the current one
 * BEFORE changing OPENAI_MODEL_SMART's default. Writes nothing to the DB.
 *
 * For each supplier: run the real searches + signal extraction ONCE, then
 * score the SAME signals with both models, so differences come only from
 * the model.
 *
 * Usage (from supplypulse-frontend/, with OPENAI_API_KEY and TAVILY_API_KEY set):
 *   node scripts/compare-models.js "Acme Textiles|Sri Lanka|Apparel" "Foo Rubber|India|Rubber" ...
 *   BASELINE=gpt-4o CANDIDATE=gpt-5-mini node scripts/compare-models.js ...
 *
 * Pass bar (see the blocker plan): mean |Δscore| ≤ 8, same band (70/40) for
 * ≥ 90% of suppliers, no empty/failed responses, and a human reads the
 * summaries. Use ~10 suppliers: big and small, English and non-English,
 * healthy and known-troubled.
 */

const { webSearch } = require("../netlify/functions/lib/agent/tools/webSearch");
const { extractSignals } = require("../netlify/functions/lib/agent/tools/extractSignals");
const { synthesizeScore } = require("../netlify/functions/lib/agent/tools/synthesizeScore");
const { generateQueries } = require("../netlify/functions/lib/agent/loop");
const { estimateCostUsd } = require("../netlify/functions/lib/agent/cost");
const { sanitizeSupplierName, sanitizeText } = require("../netlify/functions/lib/sanitize");

const BASELINE  = process.env.BASELINE  || "gpt-4o";
const CANDIDATE = process.env.CANDIDATE || "gpt-5-mini";

const band = (s) => (s >= 70 ? "healthy" : s >= 40 ? "at-risk" : "critical");

async function scoreWith(model, signals, profile) {
  process.env.OPENAI_MODEL_SMART = model;
  const ctx = { usage: [] };
  const t0 = Date.now();
  try {
    const r = await synthesizeScore(signals, profile, ctx);
    return { ok: true, ...r, costUsd: estimateCostUsd(ctx.usage), ms: Date.now() - t0 };
  } catch (err) {
    return { ok: false, error: err.message, costUsd: estimateCostUsd(ctx.usage), ms: Date.now() - t0 };
  }
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length === 0) {
    console.error('Usage: node scripts/compare-models.js "Name|Country|Category" ...');
    process.exit(1);
  }

  const rows = [];
  for (const arg of args) {
    const [rawName, rawCountry = "", rawCategory = ""] = arg.split("|");
    const name = sanitizeSupplierName(rawName);
    const country = rawCountry ? sanitizeText(rawCountry, 80) : null;
    const category = rawCategory ? sanitizeText(rawCategory, 80) : null;
    const profile = { name, country, category, criticality: "medium" };

    const ctx = { usage: [] };
    const results = (await Promise.all(
      generateQueries(name, country, category).map((q) => webSearch(q, ctx)),
    )).flat();
    const signals = await extractSignals(name, results, ctx);
    const searchAndExtractUsd = estimateCostUsd(ctx.usage);

    const base = await scoreWith(BASELINE, signals, profile);
    const cand = await scoreWith(CANDIDATE, signals, profile);
    rows.push({ name, signals: signals.length, searchAndExtractUsd, base, cand });

    console.log(`\n=== ${name} (${signals.length} signals, search+extract $${searchAndExtractUsd})`);
    for (const [label, r] of [[BASELINE, base], [CANDIDATE, cand]]) {
      if (!r.ok) { console.log(`  ${label.padEnd(12)} FAILED: ${r.error}`); continue; }
      console.log(`  ${label.padEnd(12)} ${String(r.score).padStart(3)} ${band(r.score).padEnd(8)} ${r.direction.padEnd(13)} $${r.costUsd}  ${r.ms}ms`);
      console.log(`    ${r.summary}`);
    }
  }

  const both = rows.filter((r) => r.base.ok && r.cand.ok);
  const meanDelta = both.length
    ? both.reduce((s, r) => s + Math.abs(r.base.score - r.cand.score), 0) / both.length
    : NaN;
  const sameBand = both.filter((r) => band(r.base.score) === band(r.cand.score)).length;
  const failures = rows.filter((r) => !r.cand.ok).length;

  console.log("\n=== Summary");
  console.log(`  suppliers:            ${rows.length}`);
  console.log(`  candidate failures:   ${failures}`);
  console.log(`  mean |Δscore|:        ${meanDelta.toFixed(1)}   (pass ≤ 8)`);
  console.log(`  same band:            ${sameBand}/${both.length}   (pass ≥ 90%)`);
  const pass = failures === 0 && meanDelta <= 8 && both.length > 0 && sameBand / both.length >= 0.9;
  console.log(`  automated checks:     ${pass ? "PASS" : "FAIL"} — now read the summaries above.`);
  process.exit(pass ? 0 : 1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
