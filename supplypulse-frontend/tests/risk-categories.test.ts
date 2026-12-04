import { describe, it, expect } from "vitest";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { RISK_CATEGORIES as UI_CATEGORIES } from "../src/lib/risk-categories";
import { CATEGORY_META } from "../src/components/signals/category-meta";

const require = createRequire(import.meta.url);
const { RISK_CATEGORIES, RISK_CATEGORY_KEYS, riskQueries, categoryLabel } =
  require("../netlify/functions/lib/risk-categories");
const { validateSignals } = require("../netlify/functions/lib/validation");
const { EXTRACTION_PROMPT } = require("../netlify/functions/lib/agent/prompts");

describe("risk categories: one list everywhere", () => {
  it("UI mirror matches the functions list (keys, labels, order)", () => {
    expect(UI_CATEGORIES.map((c) => [c.key, c.label]))
      .toEqual(RISK_CATEGORIES.map((c: { key: string; label: string }) => [c.key, c.label]));
  });

  it("every category has UI icon/colour metadata", () => {
    expect(Object.keys(CATEGORY_META).sort()).toEqual([...RISK_CATEGORY_KEYS].sort());
  });

  it("database CHECK constraint (latest migration defining it) matches", () => {
    const sql = readFileSync(new URL("../../supabase/migrations/0013_risk_categories.sql", import.meta.url), "utf8");
    const inList = sql.match(/CHECK \(type IN \(([^)]*)\)\)/)?.[1] ?? "";
    const keys = [...inList.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
    expect(keys.sort()).toEqual([...RISK_CATEGORY_KEYS].sort());
  });

  it("validator accepts each category and maps unknown types to 'news'", () => {
    for (const type of RISK_CATEGORY_KEYS) {
      expect(validateSignals([{ type, severity: "high", summary: "x", confidence: 80 }])[0].type).toBe(type);
    }
    expect(validateSignals([{ type: "gossip", severity: "high", summary: "x" }])[0].type).toBe("news");
  });

  it("extraction prompt lists every category", () => {
    const prompt = EXTRACTION_PROMPT("Acme", [{ title: "t", url: "https://a.example", content: "c" }]);
    for (const key of RISK_CATEGORY_KEYS) expect(prompt).toContain(`"${key}"`);
    expect(prompt).toContain("forced_labour (Forced labour):");
  });

  it("a full scan still runs exactly 5 searches", () => {
    const q = riskQueries("Acme", "Sri Lanka", "Apparel");
    expect(q).toHaveLength(5);
    expect(q.every((s: string) => s.startsWith("Acme"))).toBe(true);
    expect(categoryLabel("sanctions_trade")).toBe("Sanctions and trade");
  });
});
