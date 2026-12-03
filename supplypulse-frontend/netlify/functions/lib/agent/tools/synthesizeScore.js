/**
 * synthesizeScore — scoring + recommendation step (the "smart" model).
 *
 * Receives the validated signals array and the supplier profile, and produces
 * a validated { score, direction, summary, recommendations } object.
 *
 * Output is validated via the shared Zod ScoreOutputSchema in lib/validation.js.
 * Score is clamped to [0, 100] and direction is constrained to the enum.
 *
 * Failures THROW. A made-up default score would be persisted as a real data
 * point and could fire a false "sharp drop" alert; throwing lets the scan
 * worker retry and finally mark the job failed with no score written.
 */

const { SYSTEM_PROMPT, SYNTHESIS_PROMPT } = require("../prompts");
const { validateScoreOutput } = require("../../validation");
const { logLLM } = require("../../logger");
const { getClient, modelFor, buildCompletionParams } = require("../llm");

const MAX_TOKENS = 1200;

/**
 * Parses the model's reply. Throws unless it is JSON with a numeric score.
 * @param {string|null|undefined} text
 * @returns {object}
 */
function parseScoreReply(text) {
  if (!text || !text.trim()) {
    throw new Error("synthesizeScore: empty model response");
  }
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("synthesizeScore: model response is not valid JSON");
  }
  if (!parsed || typeof parsed !== "object" || typeof parsed.score !== "number" || !Number.isFinite(parsed.score)) {
    throw new Error("synthesizeScore: model response has no numeric score");
  }
  return parsed;
}

// ─── Public ───────────────────────────────────────────────────────────────────

/**
 * @param {Array<object>} signals   — validated signal objects
 * @param {{ name:string, country:string|null, category:string|null, criticality:string }} supplier
 * @param {{ runId?:string, supplierId?:string, usage?:Array }} [ctx]
 * @returns {Promise<{ score:number, direction:string, summary:string, recommendations:Array }>}
 */
async function synthesizeScore(signals, supplier, ctx = {}) {
  const { runId, supplierId } = ctx;
  const model = modelFor("smart");
  const userPrompt = SYNTHESIS_PROMPT(signals, supplier);

  const t0 = Date.now();
  let completion;
  try {
    completion = await getClient().chat.completions.create({
      model,
      response_format: { type: "json_object" },
      ...buildCompletionParams(model, { temperature: 0.3, maxTokens: MAX_TOKENS }),
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user",   content: userPrompt },
      ],
    });
  } catch (err) {
    logLLM({ model, step: "synthesize", supplierId, runId, usage: null, latencyMs: Date.now() - t0 });
    console.error("[synthesizeScore] LLM error:", err.message);
    throw err;
  }

  logLLM({ model, step: "synthesize", supplierId, runId, usage: completion.usage, latencyMs: Date.now() - t0 });
  if (Array.isArray(ctx.usage)) {
    ctx.usage.push({ model, usage: completion.usage });
  }

  const parsed = parseScoreReply(completion.choices[0]?.message?.content);

  // Delegate clamping and normalisation to the shared schema
  const result = validateScoreOutput(parsed);
  console.log(`[synthesizeScore] Score ${result.score}, direction: ${result.direction}`);
  return result;
}

module.exports = { synthesizeScore, parseScoreReply };
