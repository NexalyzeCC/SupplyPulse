import { describe, it, expect, afterEach, vi } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { estimateCostUsd, llmCostUsd, searchCostUsd, rateFor } =
  require("../netlify/functions/lib/agent/cost");
const { accumulatedCost } = require("../netlify/functions/scan-worker-background");

const saved = { ...process.env };
afterEach(() => {
  for (const k of ["TAVILY_USD_PER_CREDIT", "SERPER_USD_PER_QUERY"]) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
  vi.restoreAllMocks();
});

const usage = (input, output) => ({ prompt_tokens: input, completion_tokens: output });

describe("llm pricing", () => {
  it("prices known models per 1M tokens", () => {
    expect(llmCostUsd("gpt-4o", usage(1_000_000, 0))).toBeCloseTo(2.5, 6);
    expect(llmCostUsd("gpt-5-mini", usage(0, 1_000_000))).toBeCloseTo(2.0, 6);
  });

  it("matches dated snapshots by longest prefix", () => {
    expect(rateFor("gpt-4o-mini-2024-07-18")).toEqual(rateFor("gpt-4o-mini"));
    expect(rateFor("gpt-5-mini-2026-01-01")).toEqual(rateFor("gpt-5-mini"));
  });

  it("warns once and returns 0 for an unknown model", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(llmCostUsd("mystery-model-x", usage(1000, 1000))).toBe(0);
    expect(llmCostUsd("mystery-model-x", usage(1000, 1000))).toBe(0);
    expect(warn).toHaveBeenCalledTimes(1);
  });
});

describe("search pricing", () => {
  it("charges Tavily per credit and Serper per query", () => {
    expect(searchCostUsd({ provider: "tavily", credits: 5 })).toBeCloseTo(0.04, 6);
    expect(searchCostUsd({ provider: "serper", queries: 2 })).toBeCloseTo(0.002, 6);
  });

  it("honours price overrides from env", () => {
    process.env.TAVILY_USD_PER_CREDIT = "0.005";
    expect(searchCostUsd({ provider: "tavily", credits: 10 })).toBeCloseTo(0.05, 6);
  });
});

describe("estimateCostUsd", () => {
  it("adds LLM and search entries (search is no longer invisible)", () => {
    const total = estimateCostUsd([
      { model: "gpt-4o-mini", usage: usage(10_000, 1_000) },          // 0.0015 + 0.0006
      { kind: "search", provider: "tavily", credits: 5 },            // 0.04
    ]);
    expect(total).toBeCloseTo(0.0421, 5);
  });

  it("still accepts old-style entries without a kind", () => {
    expect(estimateCostUsd([{ model: "gpt-4o", usage: usage(1_000_000, 0) }])).toBe(2.5);
    expect(estimateCostUsd([])).toBe(0);
  });
});

describe("accumulatedCost (scan worker)", () => {
  it("adds each attempt's spend to the job's running total", () => {
    expect(accumulatedCost({ cost_usd: null }, 0.04)).toBe(0.04);
    expect(accumulatedCost({ cost_usd: "0.04" }, 0.045)).toBe(0.085);
    expect(accumulatedCost({ cost_usd: 0.01 }, undefined)).toBe(0.01);
  });
});
