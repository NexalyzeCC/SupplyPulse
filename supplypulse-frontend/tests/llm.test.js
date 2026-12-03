import { describe, it, expect, afterEach } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { modelFor, isReasoningModel, buildCompletionParams } =
  require("../netlify/functions/lib/agent/llm");
const { parseScoreReply } = require("../netlify/functions/lib/agent/tools/synthesizeScore");

const KEYS = ["LLM_PROVIDER", "OPENAI_MODEL_FAST", "OPENAI_MODEL_SMART", "OPENAI_REASONING_EFFORT"];
const saved = { ...process.env };
afterEach(() => {
  for (const k of KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

describe("modelFor", () => {
  it("defaults to gpt-4o-mini / gpt-4o", () => {
    delete process.env.LLM_PROVIDER;
    delete process.env.OPENAI_MODEL_FAST;
    delete process.env.OPENAI_MODEL_SMART;
    expect(modelFor("fast")).toBe("gpt-4o-mini");
    expect(modelFor("smart")).toBe("gpt-4o");
  });

  it("reads overrides from env at call time", () => {
    delete process.env.LLM_PROVIDER;
    process.env.OPENAI_MODEL_SMART = "gpt-5-mini";
    expect(modelFor("smart")).toBe("gpt-5-mini");
  });
});

describe("buildCompletionParams", () => {
  it("passes temperature and max_tokens to classic chat models", () => {
    expect(buildCompletionParams("gpt-4o", { temperature: 0.3, maxTokens: 1200 }))
      .toEqual({ temperature: 0.3, max_tokens: 1200 });
  });

  it("drops temperature and reserves reasoning budget for gpt-5 models", () => {
    delete process.env.OPENAI_REASONING_EFFORT;
    const p = buildCompletionParams("gpt-5-mini", { temperature: 0.3, maxTokens: 1200 });
    expect(p).not.toHaveProperty("temperature");
    expect(p).not.toHaveProperty("max_tokens");
    expect(p.max_completion_tokens).toBeGreaterThanOrEqual(4000);
    expect(p.reasoning_effort).toBe("low");
  });

  it("recognises reasoning models but not -chat variants", () => {
    expect(isReasoningModel("gpt-5-mini")).toBe(true);
    expect(isReasoningModel("o4-mini")).toBe(true);
    expect(isReasoningModel("gpt-5-chat-latest")).toBe(false);
    expect(isReasoningModel("gpt-4o")).toBe(false);
  });
});

describe("parseScoreReply (no more fake 50s)", () => {
  it("accepts JSON with a numeric score", () => {
    expect(parseScoreReply('{"score": 72, "summary": "ok"}').score).toBe(72);
  });

  it.each([
    ["empty", ""],
    ["whitespace", "   "],
    ["null", null],
    ["not JSON", "score: 72"],
    ["no score", '{"summary": "x"}'],
    ["string score", '{"score": "72"}'],
  ])("throws on %s", (_label, text) => {
    expect(() => parseScoreReply(text)).toThrow();
  });
});
