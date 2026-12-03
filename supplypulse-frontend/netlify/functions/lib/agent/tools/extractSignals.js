/**
 * extractSignals — GPT-4o-mini signal extraction step.
 *
 * Receives raw web search results, truncates each to 500 chars, wraps them
 * in <search_results> XML tags (prompt injection defence), and asks the model
 * to return a validated array of structured signals.
 *
 * Output is validated via the shared Zod SignalSchema in lib/validation.js.
 *
 * Returns: Array<{
 *   type, severity, summary, source_url, source_title, signal_date, confidence
 * }>
 */

const { SYSTEM_PROMPT, EXTRACTION_PROMPT } = require("../prompts");
const { validateSignals } = require("../../validation");
const { logLLM } = require("../../logger");
const { getClient, modelFor, buildCompletionParams } = require("../llm");

const MAX_TOKENS = 1500;

// ─── Public ───────────────────────────────────────────────────────────────────

/**
 * @param {string} supplierName
 * @param {Array<{ title:string, url:string, content:string, publishedDate?:string }>} results
 * @param {{ runId?:string, supplierId?:string }} [ctx]
 * @returns {Promise<Array<object>>}
 */
async function extractSignals(supplierName, results, ctx = {}) {
  if (results.length === 0) {
    console.log("[extractSignals] No search results — skipping extraction");
    return [];
  }

  const { runId, supplierId } = ctx;
  const model = modelFor("fast");
  const userPrompt = EXTRACTION_PROMPT(supplierName, results);

  const t0 = Date.now();
  let completion;
  try {
    completion = await getClient().chat.completions.create({
      model,
      response_format: { type: "json_object" },
      ...buildCompletionParams(model, { temperature: 0.2, maxTokens: MAX_TOKENS }),
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user",   content: userPrompt },
      ],
    });
  } catch (err) {
    logLLM({ model, step: "extract", supplierId, runId, usage: null, latencyMs: Date.now() - t0 });
    console.error("[extractSignals] LLM error:", err.message);
    // Throw rather than return [] — a score built from "no evidence" because
    // the model call failed would look like a clean bill of health.
    throw err;
  }

  logLLM({ model, step: "extract", supplierId, runId, usage: completion.usage, latencyMs: Date.now() - t0 });
  if (Array.isArray(ctx.usage)) {
    ctx.usage.push({ model, usage: completion.usage });
  }

  const text = completion.choices[0]?.message?.content;
  if (!text || !text.trim()) {
    throw new Error("extractSignals: empty model response");
  }

  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("extractSignals: model response is not valid JSON");
  }

  // Delegate all validation and normalisation to the shared Zod schema
  const validated = validateSignals(parsed);
  console.log(`[extractSignals] Extracted ${validated.length} valid signals`);
  return validated;
}

module.exports = { extractSignals };
