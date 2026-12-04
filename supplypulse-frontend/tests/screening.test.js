/**
 * Watchlist screening (build plan S4/S5): list parsers on small fixtures in
 * each publisher's format, name matching rules, the refuse-to-shrink guard,
 * and planning which matches to write or drop.
 */
import { describe, it, expect } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

const sources = require("../netlify/functions/lib/screening/sources");
const { buildIndex, matchName, MAX_MATCHES } = require("../netlify/functions/lib/screening/match");
const { replaceDecision, dedupeEntries } = require("../netlify/functions/lib/screening/sync");
const { planScreening } = require("../netlify/functions/lib/screening/screen");
const { parseRequest } = require("../netlify/functions/watchlist-sync-background");
const { coreWords } = require("../netlify/functions/lib/names");

const UUID_A = "11111111-1111-4111-8111-111111111111";
const UUID_B = "22222222-2222-4222-8222-222222222222";

function entry(external_id, name, extra = {}) {
  return { list_id: "ofac_sdn", external_id, name, aliases: [], programs: [], countries: [], ...extra };
}

// ─── Names ───────────────────────────────────────────────────────────────────

describe("coreWords", () => {
  it("drops legal forms and accents", () => {
    expect(coreWords("Acme Lanka (Pvt) Ltd.")).toEqual(["acme", "lanka"]);
    expect(coreWords("Société Générale Inc")).toEqual(["societe", "generale"]);
  });
});

// ─── Parsers ─────────────────────────────────────────────────────────────────

describe("parseOfac", () => {
  // OFAC CSVs: no header, -0- for null, \x1A end-of-file byte.
  const prim =
    '36,"AEROCARIBBEAN AIRLINES",-0- ,"CUBA",-0- ,-0- ,-0- ,-0- ,-0- ,-0- ,-0- ,-0- \r\n' +
    '173,"ALVAREZ, Jose",individual,"SDNTK",-0- ,-0- ,-0- ,-0- ,-0- ,-0- ,-0- ,-0- \r\n' +
    '1001,"KOREA TEST TRADING CORP",-0- ,"DPRK] [NPWMD",-0- ,-0- ,-0- ,-0- ,-0- ,-0- ,-0- ,"Website example.kp."\r\n' +
    "\x1A";
  const alt = '36,12,"aka","AERO-CARIBBEAN",-0- \r\n\x1A';
  const add = '36,25,-0- ,"Havana",Cuba,-0- \r\n\x1A';

  it("keeps entities only, with aliases, programs and countries", () => {
    const out = sources.parseOfac(prim, alt, add, "ofac_sdn");
    expect(out.map((e) => e.external_id)).toEqual(["36", "1001"]);
    expect(out[0]).toMatchObject({
      list_id: "ofac_sdn",
      name: "AEROCARIBBEAN AIRLINES",
      aliases: ["AERO-CARIBBEAN"],
      programs: ["CUBA"],
      countries: ["Cuba"],
      entity_type: "entity",
    });
    expect(out[1].programs).toEqual(["DPRK", "NPWMD"]);
    expect(out[1].remarks).toBe("Website example.kp.");
  });
});

describe("parseUflpa", () => {
  const html = `
    <h3>Section 2(d)(2)(B)(i)</h3>
    <table><tr><th>Entity</th><th>Effective</th></tr>
      <tr><td>Xinjiang Example Cotton Co., Ltd. (also known as Example Cotton; and Example Textiles)</td><td>June 21, 2022</td></tr>
      <tr><td>Bingtuan Test Group and subsidiaries</td><td>June 21, 2022</td></tr>
    </table>
    <h3>Section 2(d)(2)(B)(ii)</h3>
    <table><tr><td>Xinjiang Example Cotton Co., Ltd.</td><td>May 1, 2023</td></tr></table>`;

  it("parses names, strips 'and subsidiaries', splits aliases and merges sections", () => {
    const out = sources.parseUflpa(html);
    expect(out).toHaveLength(2);
    const cotton = out.find((e) => e.name.startsWith("Xinjiang"));
    expect(cotton.aliases).toEqual(["Example Cotton", "Example Textiles"]);
    expect(cotton.programs).toEqual([
      "UFLPA section 2(d)(2)(B)(i)",
      "UFLPA section 2(d)(2)(B)(ii)",
    ]);
    expect(out.find((e) => e.name === "Bingtuan Test Group")).toBeTruthy();
  });
});

describe("parseUkList", () => {
  const csv =
    "Report Date: 01-Dec-2026\n" +
    "Unique ID,Designation Type,Name type,Name 1,Name 2,Name 3,Name 4,Name 5,Name 6,Regime Name,Address Country,Other Information\n" +
    "RUS0001,Entity,Primary name,,,,,,EXAMPLE NEFT JSC,Russia,Russia,Oil company\n" +
    "RUS0001,Entity,Alias,,,,,,EXAMPLENEFT,Russia,Russia,\n" +
    "RUS0002,Individual,Primary name,Ivan,,,,PETROV,,Russia,Russia,\n";

  it("groups rows by Unique ID and keeps entities only", () => {
    const out = sources.parseUkList(csv);
    expect(out).toEqual([
      {
        list_id: "uk",
        external_id: "RUS0001",
        name: "EXAMPLE NEFT JSC",
        aliases: ["EXAMPLENEFT"],
        entity_type: "entity",
        programs: ["Russia"],
        countries: ["Russia"],
        remarks: "Oil company",
      },
    ]);
  });

  it("refuses a file whose header changed", () => {
    expect(() => sources.parseUkList("Report Date: x\nfoo,bar\n1,2\n")).toThrow(/unexpected CSV header/);
  });
});

describe("parseUnList", () => {
  const xml = `<CONSOLIDATED_LIST><ENTITIES>
    <ENTITY><DATAID>1</DATAID><FIRST_NAME>EXAMPLE CHARITABLE FOUNDATION &amp; CO</FIRST_NAME>
      <UN_LIST_TYPE>Al-Qaida</UN_LIST_TYPE><REFERENCE_NUMBER>QDe.001</REFERENCE_NUMBER>
      <ENTITY_ALIAS><ALIAS_NAME>EXAMPLE FOUNDATION</ALIAS_NAME></ENTITY_ALIAS>
      <ENTITY_ADDRESS><COUNTRY>Somalia</COUNTRY></ENTITY_ADDRESS></ENTITY>
  </ENTITIES></CONSOLIDATED_LIST>`;

  it("reads entities with aliases and decodes entities", () => {
    const [e] = sources.parseUnList(xml);
    expect(e).toMatchObject({
      list_id: "un",
      external_id: "QDe.001",
      name: "EXAMPLE CHARITABLE FOUNDATION & CO",
      aliases: ["EXAMPLE FOUNDATION"],
      programs: ["Al-Qaida"],
      countries: ["Somalia"],
    });
  });
});

describe("enabledLists", () => {
  it("leaves the UN list off unless opted in", () => {
    expect(sources.enabledLists({}).map((l) => l.id)).not.toContain("un");
    expect(sources.enabledLists({ WATCHLIST_ENABLE_UN: "1" }).map((l) => l.id)).toContain("un");
  });

  it("never includes EU lists or OpenSanctions", () => {
    const ids = sources.LISTS.map((l) => l.id).join(" ");
    expect(ids).not.toMatch(/eu|opensanctions/i);
  });
});

// ─── Matching ────────────────────────────────────────────────────────────────

describe("matchName", () => {
  const index = buildIndex([
    entry("1", "ROSNEFT OIL COMPANY", { aliases: ["ROSNEFT"] }),
    entry("2", "ANO DIALOG"),
    entry("3", "GLOBAL TRADING LLC"),
    entry("4", "Xinjiang Example Cotton Co., Ltd.", { list_id: "uflpa" }),
  ]);

  it("matches on a distinctive word, ignoring legal forms", () => {
    const [m] = matchName("Rosneft (Pvt) Ltd", index);
    expect(m.entry.external_id).toBe("1");
    expect(m.score).toBe(1);
  });

  it("needs a shared distinctive word, not just generic ones", () => {
    expect(matchName("Global Trading Lanka", index)).toEqual([]);
  });

  it("rejects a single shared word that is only half of the name", () => {
    expect(matchName("Dialog Axiata PLC", index)).toEqual([]);
  });

  it("caps the results at 5 per supplier", () => {
    const many = buildIndex(
      Array.from({ length: 9 }, (_, i) => entry(String(i), `Zephyrine Ceylon ${i}`)),
    );
    expect(matchName("Zephyrine Ceylon", many)).toHaveLength(MAX_MATCHES);
  });
});

// ─── Sync guard ──────────────────────────────────────────────────────────────

describe("replaceDecision", () => {
  it("refuses an empty download", () => {
    expect(replaceDecision(100, 0).ok).toBe(false);
  });

  it("refuses a list that shrank by more than 20%", () => {
    expect(replaceDecision(1000, 799).ok).toBe(false);
    expect(replaceDecision(1000, 800).ok).toBe(true);
  });

  it("accepts the first import and growth", () => {
    expect(replaceDecision(0, 5).ok).toBe(true);
    expect(replaceDecision(100, 150).ok).toBe(true);
  });
});

describe("dedupeEntries", () => {
  it("merges repeated ids into one entry with aliases", () => {
    const out = dedupeEntries([
      entry("9", "Alpha Co", { programs: ["A"] }),
      entry("9", "Alpha Company", { programs: ["B"] }),
    ]);
    expect(out).toHaveLength(1);
    expect(out[0].aliases).toEqual(["Alpha Company"]);
    expect(out[0].programs).toEqual(["A", "B"]);
  });
});

describe("planScreening", () => {
  const index = buildIndex([entry("1", "ROSNEFT")]);
  const now = new Date("2026-12-01T00:00:00Z");

  it("upserts current matches and drops only pending ones that no longer match", () => {
    const suppliers = [
      { id: UUID_A, user_id: "u1", name: "Rosneft" },
      { id: UUID_B, user_id: "u1", name: "Lanka Tea Exports" },
    ];
    const existing = [
      { id: "m1", supplier_id: UUID_A, list_id: "ofac_sdn", entry_external_id: "1", status: "pending" },
      { id: "m2", supplier_id: UUID_B, list_id: "ofac_sdn", entry_external_id: "7", status: "pending" },
      { id: "m3", supplier_id: UUID_B, list_id: "ofac_sdn", entry_external_id: "8", status: "dismissed" },
    ];
    const { upserts, staleIds } = planScreening(suppliers, existing, index, now);
    expect(upserts).toHaveLength(1);
    expect(upserts[0]).toMatchObject({ supplier_id: UUID_A, user_id: "u1", entry_external_id: "1", last_seen_at: now.toISOString() });
    expect(upserts[0]).not.toHaveProperty("status"); // a person's decision is never overwritten
    expect(staleIds).toEqual(["m2"]);
  });
});

describe("watchlist-sync-background parseRequest", () => {
  it("defaults to a full sync", () => {
    expect(parseRequest("")).toEqual({ mode: "full" });
  });

  it("screens only valid supplier ids", () => {
    expect(parseRequest(JSON.stringify({ mode: "screen", supplierIds: [UUID_A, "nope"] })))
      .toEqual({ mode: "screen", supplierIds: [UUID_A] });
    expect(parseRequest(JSON.stringify({ mode: "screen", supplierIds: ["nope"] }))).toBeNull();
  });

  it("rejects malformed JSON", () => {
    expect(parseRequest("{")).toBeNull();
  });
});

describe("decodeEntities", () => {
  it("decodes named and numeric entities once, never twice", () => {
    expect(sources.decodeEntities("A &amp; B &lt;Ltd&gt; &#39;x&#x27; &nbsp;")).toBe("A & B <Ltd> 'x'  ");
    expect(sources.decodeEntities("&amp;lt;")).toBe("&lt;");
    expect(sources.decodeEntities("&#38;lt;")).toBe("&lt;");
    expect(sources.decodeEntities("&amp;#60;")).toBe("&#60;");
  });

  it("leaves unknown names and invalid code points alone", () => {
    expect(sources.decodeEntities("&bogus; &#0; &#x110000;")).toBe("&bogus; &#0; &#x110000;");
  });
});
