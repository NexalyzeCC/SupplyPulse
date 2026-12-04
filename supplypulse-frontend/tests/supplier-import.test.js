import { describe, it, expect } from "vitest";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";

const require = createRequire(import.meta.url);
const { parseCsv, detectDelimiter } = require("../netlify/functions/lib/csv");
const {
  planImport, mapHeader, nameKey, isSameSupplier, MAX_IMPORT_ROWS,
} = require("../netlify/functions/lib/supplier-import");
const { SupplierImport } = require("../netlify/functions/lib/schemas");
const { queuesFirstScans } = require("../netlify/functions/supplier-import");

const HEADER = "name,country,category,criticality,alert_threshold";
const csv = (...lines) => [HEADER, ...lines].join("\n");
const ctx = (over = {}) => ({ existing: [], limit: 25, ...over });

describe("parseCsv", () => {
  it("handles quotes, escaped quotes, embedded commas and newlines", () => {
    const { rows } = parseCsv('a,b\n"Acme, Inc","He said ""hi""\nthere"\n');
    expect(rows).toEqual([["a", "b"], ["Acme, Inc", 'He said "hi"\nthere']]);
  });

  it("handles CRLF, a BOM and blank lines", () => {
    const { rows } = parseCsv("﻿name,country\r\n\r\nAcme,LK\r\n,\r\n");
    expect(rows).toEqual([["name", "country"], ["Acme", "LK"]]);
  });

  it("detects semicolon and tab delimiters", () => {
    expect(detectDelimiter("name;country\nA;B")).toBe(";");
    expect(detectDelimiter("name\tcountry")).toBe("\t");
    expect(detectDelimiter('"a;b",c')).toBe(",");
    expect(parseCsv("name;country\nAcme;Sri Lanka").rows[1]).toEqual(["Acme", "Sri Lanka"]);
  });

  it("keeps an empty last field", () => {
    expect(parseCsv("a,b,\n").rows).toEqual([["a", "b", ""]]);
  });
});

describe("mapHeader", () => {
  it("accepts common spellings in any order and case", () => {
    expect(mapHeader(["Country", "Supplier Name", "Alert_Threshold", "Industry"]))
      .toEqual({ country: 0, name: 1, alert_threshold: 2, category: 3 });
  });
});

describe("nameKey / isSameSupplier", () => {
  it("ignores case, punctuation and legal form", () => {
    expect(nameKey("Acme Textiles (Pvt) Ltd.")).toBe(nameKey("ACME TEXTILES LIMITED"));
    expect(nameKey("Ltd")).toBe("ltd"); // all legal words → keep them
  });

  it("treats a blank country as matching any country", () => {
    const a = { nameKey: "acme", countryKey: "" };
    expect(isSameSupplier(a, { nameKey: "acme", countryKey: "india" })).toBe(true);
    expect(isSameSupplier({ nameKey: "acme", countryKey: "sri lanka" }, { nameKey: "acme", countryKey: "india" })).toBe(false);
  });
});

describe("planImport", () => {
  it("adds valid rows with defaults", () => {
    const r = planImport(csv("Acme Textiles,Sri Lanka,Apparel,,"), ctx());
    expect(r.ok).toBe(true);
    expect(r.toInsert).toEqual([{
      name: "Acme Textiles", country: "Sri Lanka", category: "Apparel", criticality: "medium", alert_threshold: 40,
    }]);
    expect(r.summary).toMatchObject({ total: 1, toAdd: 1, duplicates: 0, invalid: 0, overLimit: 0 });
  });

  it("reports row problems with spreadsheet line numbers", () => {
    const r = planImport(csv("Good Co,LK,,high,30", ",LK,,,", "Bad Crit,LK,,urgent,", "Bad Threshold,LK,,,150"), ctx());
    expect(r.rows.map((x) => [x.line, x.status])).toEqual([[2, "ok"], [3, "invalid"], [4, "invalid"], [5, "invalid"]]);
    expect(r.rows[1].problems).toEqual(["Name is missing"]);
    expect(r.rows[2].problems[0]).toMatch(/Criticality/);
    expect(r.rows[3].problems[0]).toMatch(/threshold/);
    expect(r.toInsert).toHaveLength(1);
  });

  it("removes duplicates within the file and against existing suppliers", () => {
    const r = planImport(
      csv("Acme Pvt Ltd,Sri Lanka,,,", "ACME LIMITED,Sri Lanka,,,", "Acme,India,,,", "Beta Rubber,,,,"),
      ctx({ existing: [{ name: "Beta Rubber Co", country: "Sri Lanka" }] }),
    );
    expect(r.rows.map((x) => x.status)).toEqual(["ok", "duplicate", "ok", "duplicate"]);
    expect(r.rows[1].problems[0]).toBe("Same supplier as line 2");
    expect(r.rows[3].problems[0]).toBe('Already in your suppliers as "Beta Rubber Co"');
    expect(r.summary).toMatchObject({ toAdd: 2, duplicates: 2 });
  });

  it("caps at the plan's supplier limit, counting existing suppliers", () => {
    const lines = Array.from({ length: 5 }, (_, i) => `Supplier ${i},LK,,,`);
    const r = planImport(csv(...lines), ctx({ limit: 3, existing: [{ name: "Old", country: null }] }));
    expect(r.rows.map((x) => x.status)).toEqual(["ok", "ok", "over_limit", "over_limit", "over_limit"]);
    expect(r.summary).toMatchObject({ toAdd: 2, overLimit: 3, existing: 1, limit: 3 });
  });

  it("does not let invalid or duplicate rows use up the limit", () => {
    const r = planImport(csv(",LK,,,", "A,LK,,,", "A,LK,,,", "B,LK,,,"), ctx({ limit: 2 }));
    expect(r.rows.map((x) => x.status)).toEqual(["invalid", "ok", "duplicate", "ok"]);
  });

  it("sanitises names and never imports extra columns", () => {
    const r = planImport("name,slack_webhook,user_id\n<b>Acme</b>,https://evil.example,someone-else\n", ctx());
    expect(r.toInsert).toEqual([{
      name: "bAcme/b", country: null, category: null, criticality: "medium", alert_threshold: 40,
    }]);
  });

  it("rejects files without a name column, without rows, or too long", () => {
    expect(planImport("", ctx())).toMatchObject({ ok: false, error: "empty_file" });
    expect(planImport("country\nLK", ctx())).toMatchObject({ ok: false, error: "missing_name_column" });
    expect(planImport(HEADER, ctx())).toMatchObject({ ok: false, error: "no_rows" });
    const many = Array.from({ length: MAX_IMPORT_ROWS + 1 }, (_, i) => `S${i},,,,`);
    expect(planImport(csv(...many), ctx({ limit: 500 }))).toMatchObject({ ok: false, error: "too_many_rows" });
  });

  it("accepts the downloadable template", () => {
    const template = readFileSync(new URL("../public/supplier-import-template.csv", import.meta.url), "utf8");
    const r = planImport(template, ctx());
    expect(r.ok).toBe(true);
    expect(r.summary.toAdd).toBe(2);
    expect(r.toInsert[1]).toMatchObject({ criticality: "medium", alert_threshold: 40 });
  });
});

describe("supplier-import endpoint rules", () => {
  it("queues instant first scans only for paid and granted plans", () => {
    expect(queuesFirstScans({ tier: "starter", source: "subscription" })).toBe(false);
    expect(queuesFirstScans({ tier: "pro", source: "grant" })).toBe(true);
    expect(queuesFirstScans({ tier: "enterprise", source: "subscription" })).toBe(true);
  });

  it("schema strips unknown keys and caps size", () => {
    const ok = SupplierImport.safeParse({ csv: "name\nA", dryRun: false, user_id: "x" });
    expect(ok.success).toBe(true);
    expect(ok.data).toEqual({ csv: "name\nA", dryRun: false });
    expect(SupplierImport.safeParse({ csv: "x".repeat(128 * 1024 + 1) }).success).toBe(false);
  });
});
