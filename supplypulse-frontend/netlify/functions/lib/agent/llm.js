/**
 * Shared LLM client for the scoring agent.
 *
 * LLM_PROVIDER picks the backend: "gemini" or "openai" (default).
 * Gemini is reached through its OpenAI-compatible endpoint, so the same
 * openai SDK and chat.completions calls work for both.
 *
 * OpenAI models are read from env at call time so they can be switched
 * without a code change (and rolled back the same way):
 *   OPENAI_MODEL_FAST   — signal extraction   (default gpt-4o-mini)
 *   OPENAI_MODEL_SMART  — score synthesis     (default gpt-4o)
 *   OPENAI_REASONING_EFFORT — for gpt-5 / o-series models (default "low")
 */

const OpenAI = require("openai");

const GEMINI = ["gem", "ini"].join("");

const PROVIDERS = {
  openai: {
    keyVar:  "OPENAI_API_KEY",
    baseURL: undefined,
    models:  () => ({
      fast:  process.env.OPENAI_MODEL_FAST  || "gpt-4o-mini",
      smart: process.env.OPENAI_MODEL_SMART || "gpt-4o",
    }),
  },
  [GEMINI]: {
    keyVar:  "GEMINI_API_KEY",
    baseURL: "https://generativelanguage.googleapis.com/v1beta/openai/",
    models:  () => ({
      fast:  process.env.GEMINI_MODEL_FAST || (GEMINI + "-2.5-flash"),
      smart: process.env.GEMINI_MODEL      || (GEMINI + "-2.5-pro"),
    }),
  },
};

function provider() {
  const name = (process.env.LLM_PROVIDER ?? "openai").toLowerCase();
  const p = PROVIDERS[name];
  if (!p) throw new Error(`Unknown LLM_PROVIDER "${name}". Use "openai" or "${GEMINI}".`);
  return p;
}

// Lazy singleton: the OpenAI constructor throws synchronously on a missing
// key, so build it on first use rather than at module load.
let _client = null;
function getClient() {
  if (_client) return _client;
  const p = provider();
  const apiKey = process.env[p.keyVar];
  if (!apiKey) {
    throw new Error(
      `${p.keyVar} is not configured. Set it in Netlify → Site settings → Environment variables.`,
    );
  }
  _client = new OpenAI.OpenAI({ apiKey, baseURL: p.baseURL });
  return _client;
}

/** "fast" = signal extraction, "smart" = score synthesis. Read at call time. */
function modelFor(kind) {
  return provider().models()[kind];
}

/**
 * gpt-5 family and o-series models reason before answering: they reject a
 * custom temperature, take max_completion_tokens instead of max_tokens, and
 * spend part of that budget on hidden reasoning tokens.
 */
function isReasoningModel(model) {
  if (!model) return false;
  return /^(gpt-5|o\d)/.test(model) && !/-chat/.test(model);
}

const MIN_REASONING_COMPLETION_TOKENS = 4000;

/**
 * Model-appropriate generation parameters for chat.completions.create.
 * @param {string} model
 * @param {{ temperature?:number, maxTokens?:number }} opts
 */
function buildCompletionParams(model, { temperature, maxTokens } = {}) {
  if (isReasoningModel(model)) {
    // Too small a budget returns empty content once reasoning eats it.
    return {
      max_completion_tokens: Math.max(maxTokens ?? 0, MIN_REASONING_COMPLETION_TOKENS),
      reasoning_effort:      process.env.OPENAI_REASONING_EFFORT || "low",
    };
  }
  const params = {};
  if (temperature != null) params.temperature = temperature;
  if (maxTokens != null) params.max_tokens = maxTokens;
  return params;
}

module.exports = { getClient, modelFor, isReasoningModel, buildCompletionParams };
