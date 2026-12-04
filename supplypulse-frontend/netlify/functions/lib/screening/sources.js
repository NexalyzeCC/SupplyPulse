/**
 * Free government watchlists and their parsers. Only ENTITIES are kept
 * (suppliers are companies); individuals, vessels and aircraft are skipped.
 *
 * Licensing (build plan): EU lists and OpenSanctions bulk data stay out.
 *   • OFAC (US Treasury) and UFLPA (US DHS): US government works.
 *   • UK Sanctions List (FCDO): Open Government Licence v3.0.
 *   • UN Security Council list: OFF unless WATCHLIST_ENABLE_UN=1 — enable
 *     only after confirming the UN's terms allow commercial reuse. UN
 *     designations are also implemented in the UK list.
 *   • World Bank debarred firms: no official download; not implemented.
 *
 * URLs can be overridden with WATCHLIST_URL_<LIST_ID> (e.g. for tests or if
 * a publisher moves a file). Parsers are pure and exported for tests.
 */

const crypto = require("node:crypto");
const { parseCsv } = require("../csv");
const { coreWords } = require("../names");

const OFAC_BASE = "https://sanctionslistservice.ofac.treas.gov/api/PublicationPreview/exports";

const LISTS = [
  {
    id: "ofac_sdn",
    name: "OFAC Specially Designated Nationals (SDN) List",
    publisher: "US Treasury, Office of Foreign Assets Control",
    files: { sdn: `${OFAC_BASE}/SDN.CSV`, alt: `${OFAC_BASE}/ALT.CSV`, add: `${OFAC_BASE}/ADD.CSV` },
    parse: (f) => parseOfac(f.sdn, f.alt, f.add, "ofac_sdn"),
  },
  {
    id: "ofac_cons",
    name: "OFAC Consolidated (non-SDN) Sanctions List",
    publisher: "US Treasury, Office of Foreign Assets Control",
    files: { sdn: `${OFAC_BASE}/CONS_PRIM.CSV`, alt: `${OFAC_BASE}/CONS_ALT.CSV` },
    parse: (f) => parseOfac(f.sdn, f.alt, null, "ofac_cons"),
  },
  {
    id: "uflpa",
    name: "UFLPA Entity List",
    publisher: "US Department of Homeland Security",
    files: { html: "https://www.dhs.gov/uflpa-entity-list" },
    parse: (f) => parseUflpa(f.html),
  },
  {
    id: "uk",
    name: "UK Sanctions List",
    publisher: "UK Foreign, Commonwealth & Development Office",
    files: { csv: "https://sanctionslist.fcdo.gov.uk/docs/UK-Sanctions-List.csv" },
    parse: (f) => parseUkList(f.csv),
  },
  {
    id: "un",
    name: "UN Security Council Consolidated List",
    publisher: "United Nations Security Council",
    files: { xml: "https://scsanctions.un.org/resources/xml/en/consolidated.xml" },
    parse: (f) => parseUnList(f.xml),
    optIn: "WATCHLIST_ENABLE_UN",
  },
];

function enabledLists(env = process.env) {
  return LISTS.filter((l) => !l.optIn || env[l.optIn] === "1");
}

/** The file URLs for a list, honouring WATCHLIST_URL_<ID>[_<FILE>] overrides. */
function listFiles(list, env = process.env) {
  const out = {};
  for (const [key, url] of Object.entries(list.files)) {
    out[key] = env[`WATCHLIST_URL_${list.id.toUpperCase()}_${key.toUpperCase()}`] || url;
  }
  return out;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

const clean = (s) => String(s ?? "").replace(/\s+/g, " ").trim();

/** OFAC writes nulls as "-0-" (often with a trailing space). */
const ofacValue = (s) => {
  const v = clean(s);
  return v === "-0-" ? "" : v;
};

const NAMED_ENTITIES = {
  nbsp: " ", amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", rsquo: "'", lsquo: "'",
};

/**
 * Decodes HTML/XML entities in one pass, so "&amp;lt;" becomes "&lt;", not
 * "<" (decoding &amp; first and then the rest would unescape twice).
 * Unknown names and out-of-range code points are left as they are.
 */
function decodeEntities(s) {
  return String(s ?? "").replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (match, ref) => {
    if (ref[0] !== "#") return NAMED_ENTITIES[ref.toLowerCase()] ?? match;
    const code = ref[1] === "x" || ref[1] === "X" ? parseInt(ref.slice(2), 16) : Number(ref.slice(1));
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
  });
}

const stripTags = (html) => clean(decodeEntities(String(html ?? "").replace(/<[^>]*>/g, " ")));

/** Drops the DOS end-of-file byte OFAC appends. */
const stripEof = (s) => String(s ?? "").replace(/\u001a/g, "");

/** Id from the name's words, so punctuation changes on the page don't create a new entry. */
function stableId(text) {
  return crypto.createHash("sha256").update(coreWords(text).join(" ")).digest("hex").slice(0, 16);
}

// ─── OFAC (SDN / consolidated) ───────────────────────────────────────────────
// SDN.CSV / CONS_PRIM.CSV, no header: ent_num, name, type, program, title,
//   call_sign, vess_type, tonnage, grt, vess_flag, vess_owner, remarks.
//   type is "individual", "vessel", "aircraft", or -0- for an entity.
// ALT.CSV: ent_num, alt_num, alt_type, alt_name, alt_remarks.
// ADD.CSV: ent_num, add_num, address, city_state, country, add_remarks.

function parseOfac(primCsv, altCsv, addCsv, listId) {
  const aliases = new Map();
  for (const r of parseCsv(stripEof(altCsv)).rows) {
    const name = ofacValue(r[3]);
    if (!name) continue;
    const id = clean(r[0]);
    if (!aliases.has(id)) aliases.set(id, []);
    aliases.get(id).push(name);
  }
  const countries = new Map();
  for (const r of parseCsv(stripEof(addCsv ?? "")).rows) {
    const c = ofacValue(r[4]);
    if (!c) continue;
    const id = clean(r[0]);
    if (!countries.has(id)) countries.set(id, new Set());
    countries.get(id).add(c);
  }

  const entries = [];
  for (const r of parseCsv(stripEof(primCsv)).rows) {
    const id = clean(r[0]);
    const name = ofacValue(r[1]);
    if (!/^\d+$/.test(id) || !name) continue;
    if (ofacValue(r[2]) !== "") continue; // individuals, vessels, aircraft
    const programs = ofacValue(r[3]).replace(/^\[|\]$/g, "").split(/\]\s*\[/).map(clean).filter(Boolean);
    entries.push({
      list_id: listId,
      external_id: id,
      name,
      aliases: aliases.get(id) ?? [],
      entity_type: "entity",
      programs,
      countries: [...(countries.get(id) ?? [])],
      remarks: ofacValue(r[11]).slice(0, 1000) || null,
    });
  }
  return entries;
}

// ─── UFLPA Entity List (HTML tables) ─────────────────────────────────────────
// Each row: "Name (also known as A; and B) | Effective date". Alias wording
// varies: "also known as", "formerly known as", "and two aliases:",
// "including three aliases:". Names can contain their own parentheses.

const ALIAS_OPENER = /^\((?:also known as|formerly known as|and (?:\w+ )?alias(?:es)?:|including (?:\w+ )?alias(?:es)?:)/i;

function splitUflpaName(text) {
  const t = clean(text);
  for (let i = t.indexOf("("); i !== -1; i = t.indexOf("(", i + 1)) {
    if (!ALIAS_OPENER.test(t.slice(i))) continue;
    let depth = 0;
    let end = -1;
    for (let j = i; j < t.length; j++) {
      if (t[j] === "(") depth++;
      else if (t[j] === ")" && --depth === 0) { end = j; break; }
    }
    if (end === -1) break;
    const inner = t.slice(i + 1, end)
      .replace(/^(?:also known as|formerly known as|and (?:\w+ )?alias(?:es)?:|including (?:\w+ )?alias(?:es)?:)/i, "");
    const aliases = inner.split(";").map((a) => clean(clean(a).replace(/^and\s+/i, ""))).filter(Boolean);
    return { name: clean(t.slice(0, i)), aliases };
  }
  // "… and subsidiaries" / "… and its subordinate and affiliated entities"
  return { name: clean(t.replace(/\s+and (?:its )?(?:subsidiaries|subordinate.*)$/i, "")), aliases: [] };
}

function parseUflpa(html) {
  const entries = [];
  const sectionRe = /Section\s+2\(d\)\(2\)\(B\)\((i{1,3}|iv|v|vi)\)/gi;
  const tableRe = /<table[\s\S]*?<\/table>/gi;
  let m;
  while ((m = tableRe.exec(String(html ?? "")))) {
    const before = html.slice(Math.max(0, m.index - 1500), m.index);
    const sections = [...before.matchAll(sectionRe)];
    const section = sections.length ? `UFLPA section 2(d)(2)(B)(${sections[sections.length - 1][1]})` : "UFLPA";
    for (const row of m[0].matchAll(/<tr[\s\S]*?<\/tr>/gi)) {
      const cells = [...row[0].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((c) => stripTags(c[1]));
      if (cells.length < 1 || !cells[0]) continue;
      const { name, aliases } = splitUflpaName(cells[0]);
      if (!name) continue;
      entries.push({
        list_id: "uflpa",
        external_id: stableId(name),
        name,
        aliases,
        entity_type: "entity",
        programs: [section],
        countries: ["China"],
        remarks: cells[1] ? `Effective ${cells[1]}` : null,
      });
    }
  }
  // The same entity can appear in two sections — merge by id.
  const byId = new Map();
  for (const e of entries) {
    const prev = byId.get(e.external_id);
    if (!prev) byId.set(e.external_id, e);
    else {
      prev.aliases = [...new Set([...prev.aliases, ...e.aliases])];
      prev.programs = [...new Set([...prev.programs, ...e.programs])];
    }
  }
  return [...byId.values()];
}

// ─── UK Sanctions List (CSV) ─────────────────────────────────────────────────
// Line 1 "Report Date: …", line 2 the header. One row per name × address ×
// …, grouped by "Unique ID". Entity names are in "Name 6".

function parseUkList(csvText) {
  const text = String(csvText ?? "").replace(/^﻿/, "").replace(/^Report Date:[^\n]*\n/, "");
  const { rows } = parseCsv(text);
  if (rows.length < 2) return [];
  const header = rows[0].map(clean);
  const col = (name) => header.indexOf(name);
  const C = {
    id: col("Unique ID"), type: col("Designation Type"), nameType: col("Name type"),
    regime: col("Regime Name"), country: col("Address Country"), other: col("Other Information"),
    names: ["Name 6", "Name 1", "Name 2", "Name 3", "Name 4", "Name 5"].map(col),
  };
  if (C.id < 0 || C.type < 0 || C.names[0] < 0) {
    throw new Error("UK Sanctions List: unexpected CSV header");
  }

  const byId = new Map();
  for (const r of rows.slice(1)) {
    if (clean(r[C.type]).toLowerCase() !== "entity") continue;
    const id = clean(r[C.id]);
    const name = clean(C.names.map((i) => (i >= 0 ? clean(r[i]) : "")).filter(Boolean).join(" "));
    if (!id || !name) continue;
    if (!byId.has(id)) {
      byId.set(id, { primary: null, names: new Set(), programs: new Set(), countries: new Set(), remarks: "" });
    }
    const e = byId.get(id);
    if (clean(r[C.nameType]).toLowerCase() === "primary name" && !e.primary) e.primary = name;
    e.names.add(name);
    if (C.regime >= 0 && clean(r[C.regime])) e.programs.add(clean(r[C.regime]));
    if (C.country >= 0 && clean(r[C.country])) e.countries.add(clean(r[C.country]));
    if (C.other >= 0 && !e.remarks) e.remarks = clean(r[C.other]).slice(0, 1000);
  }

  return [...byId.entries()].map(([id, e]) => {
    const name = e.primary ?? [...e.names][0];
    return {
      list_id: "uk",
      external_id: id,
      name,
      aliases: [...e.names].filter((n) => n !== name),
      entity_type: "entity",
      programs: [...e.programs],
      countries: [...e.countries],
      remarks: e.remarks || null,
    };
  });
}

// ─── UN Security Council Consolidated List (XML) ─────────────────────────────

function xmlTag(block, tag) {
  const m = block.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`));
  return m ? clean(decodeEntities(m[1])) : "";
}

function parseUnList(xml) {
  const entries = [];
  for (const m of String(xml ?? "").matchAll(/<ENTITY>([\s\S]*?)<\/ENTITY>/g)) {
    const b = m[1];
    const name = clean(["FIRST_NAME", "SECOND_NAME", "THIRD_NAME", "FOURTH_NAME"].map((t) => xmlTag(b, t)).join(" "));
    const id = xmlTag(b, "REFERENCE_NUMBER") || xmlTag(b, "DATAID");
    if (!name || !id) continue;
    const aliases = [...b.matchAll(/<ALIAS_NAME>([\s\S]*?)<\/ALIAS_NAME>/g)].map((a) => clean(decodeEntities(a[1]))).filter(Boolean);
    const countries = [...b.matchAll(/<COUNTRY>([\s\S]*?)<\/COUNTRY>/g)].map((c) => clean(decodeEntities(c[1]))).filter(Boolean);
    entries.push({
      list_id: "un",
      external_id: id,
      name,
      aliases: [...new Set(aliases)],
      entity_type: "entity",
      programs: [xmlTag(b, "UN_LIST_TYPE")].filter(Boolean),
      countries: [...new Set(countries)],
      remarks: xmlTag(b, "COMMENTS1").slice(0, 1000) || null,
    });
  }
  return entries;
}

module.exports = {
  LISTS,
  enabledLists,
  listFiles,
  parseOfac,
  parseUflpa,
  splitUflpaName,
  parseUkList,
  parseUnList,
  decodeEntities,
};
