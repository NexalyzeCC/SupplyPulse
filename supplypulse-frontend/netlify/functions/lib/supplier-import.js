/**
 * Pure logic for the supplier CSV import (supplier-import.js): header
 * mapping, row validation, duplicate removal and the plan's supplier cap.
 * Exported piece by piece for tests; no I/O here.
 */

const { parseCsv } = require("./csv");
const { sanitizeText, sanitizeSupplierName } = require("./sanitize");

const MAX_IMPORT_ROWS = 200;
const DEFAULT_CRITICALITY = "medium";
const DEFAULT_THRESHOLD = 40;
const CRITICALITIES = ["low", "medium", "high", "critical"];

/** Accepted header spellings, after normaliseHeader(). */
const HEADER_ALIASES = {
  name: ["name", "supplier", "supplier name", "company", "company name", "vendor", "vendor name"],
  country: ["country", "country region", "location"],
  category: ["category", "industry", "sector"],
  criticality: ["criticality", "importance", "priority"],
  alert_threshold: ["alert threshold", "threshold"],
};

// Legal-form words dropped when comparing names ("Acme Pvt Ltd" = "Acme Limited").
const LEGAL_WORDS = new Set([
  "ltd", "limited", "pvt", "private", "plc", "inc", "incorporated", "llc", "llp",
  "co", "company", "corp", "corporation", "gmbh", "ag", "sa", "srl", "bv", "nv",
  "pte", "pty", "sdn", "bhd", "lda", "spa",
]);

function normaliseHeader(h) {
  return String(h ?? "").replace(/^﻿/, "").toLowerCase().replace(/[_\-/]+/g, " ").replace(/\s+/g, " ").trim();
}

/** @returns {Record<string, number>} field → column index (only found fields) */
function mapHeader(headerRow) {
  const map = {};
  headerRow.forEach((raw, idx) => {
    const h = normaliseHeader(raw);
    for (const [field, aliases] of Object.entries(HEADER_ALIASES)) {
      if (map[field] === undefined && aliases.includes(h)) map[field] = idx;
    }
  });
  return map;
}

/** Comparison key for a supplier name: case, punctuation and legal form ignored. */
function nameKey(name) {
  const words = String(name ?? "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .split(" ")
    .filter(Boolean);
  const core = words.filter((w) => !LEGAL_WORDS.has(w));
  return (core.length ? core : words).join(" ");
}

function countryKey(country) {
  return String(country ?? "").normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
}

/** Same supplier: same name key, and same country unless either is blank. */
function isSameSupplier(a, b) {
  if (a.nameKey !== b.nameKey) return false;
  return !a.countryKey || !b.countryKey || a.countryKey === b.countryKey;
}

/**
 * Validates one data row.
 * @returns {{ supplier: object|null, problems: string[] }}
 */
function validateRow(cells, header) {
  const cell = (field) => (header[field] === undefined ? "" : String(cells[header[field]] ?? "").trim());
  const problems = [];

  const rawName = cell("name");
  let name = null;
  if (!rawName) {
    problems.push("Name is missing");
  } else {
    name = sanitizeSupplierName(rawName);
    if (!name) problems.push("Name has no usable characters");
  }

  let criticality = DEFAULT_CRITICALITY;
  const rawCrit = cell("criticality").toLowerCase();
  if (rawCrit) {
    if (CRITICALITIES.includes(rawCrit)) criticality = rawCrit;
    else problems.push("Criticality must be low, medium, high or critical");
  }

  let alert_threshold = DEFAULT_THRESHOLD;
  const rawThreshold = cell("alert_threshold");
  if (rawThreshold) {
    const n = /^\d{1,3}$/.test(rawThreshold) ? Number(rawThreshold) : NaN;
    if (Number.isInteger(n) && n >= 0 && n <= 100) alert_threshold = n;
    else problems.push("Alert threshold must be a whole number from 0 to 100");
  }

  const country = sanitizeText(cell("country"), 80) || null;
  const category = sanitizeText(cell("category"), 80) || null;

  if (problems.length) return { supplier: null, problems, name: name || rawName.slice(0, 100) };
  return { supplier: { name, country, category, criticality, alert_threshold }, problems, name };
}

/**
 * Parses and checks a CSV against the user's current suppliers and limit.
 *
 * @param {string} csvText
 * @param {{ existing: Array<{ name:string, country:string|null }>, limit: number }} ctx
 * @returns {{ ok:false, error:string, message:string }
 *         | { ok:true, rows:Array<object>, toInsert:Array<object>, summary:object }}
 *   rows[i].status: "ok" | "invalid" | "duplicate" | "over_limit"
 *   rows[i].line:   1-based line in the spreadsheet (header = line 1)
 */
function planImport(csvText, { existing, limit }) {
  const { rows: table } = parseCsv(csvText);
  if (table.length === 0) {
    return { ok: false, error: "empty_file", message: "The file is empty." };
  }

  const header = mapHeader(table[0]);
  if (header.name === undefined) {
    return {
      ok: false,
      error: "missing_name_column",
      message: 'The first row must be a header with a "name" column. Download the template to see the format.',
    };
  }

  const dataRows = table.slice(1);
  if (dataRows.length === 0) {
    return { ok: false, error: "no_rows", message: "The file has a header but no suppliers." };
  }
  if (dataRows.length > MAX_IMPORT_ROWS) {
    return {
      ok: false,
      error: "too_many_rows",
      message: `The file has ${dataRows.length} suppliers; the most one import can take is ${MAX_IMPORT_ROWS}.`,
    };
  }

  const known = existing.map((s) => ({
    name: s.name,
    nameKey: nameKey(s.name),
    countryKey: countryKey(s.country),
  }));
  const accepted = []; // { nameKey, countryKey, line }
  const available = Math.max(0, limit - existing.length);

  const rows = dataRows.map((cells, i) => {
    const line = i + 2;
    const { supplier, problems, name } = validateRow(cells, header);
    if (!supplier) return { line, name, status: "invalid", problems };

    const key = { nameKey: nameKey(supplier.name), countryKey: countryKey(supplier.country) };
    const inAccount = known.find((k) => isSameSupplier(k, key));
    if (inAccount) {
      return { line, ...supplier, status: "duplicate", problems: [`Already in your suppliers as "${inAccount.name}"`] };
    }
    const inFile = accepted.find((k) => isSameSupplier(k, key));
    if (inFile) {
      return { line, ...supplier, status: "duplicate", problems: [`Same supplier as line ${inFile.line}`] };
    }

    accepted.push({ ...key, line });
    if (accepted.length > available) {
      return { line, ...supplier, status: "over_limit", problems: [`Over your plan's limit of ${limit} suppliers`] };
    }
    return { line, ...supplier, status: "ok", problems: [] };
  });

  const count = (status) => rows.filter((r) => r.status === status).length;
  const toInsert = rows
    .filter((r) => r.status === "ok")
    .map(({ name, country, category, criticality, alert_threshold }) =>
      ({ name, country, category, criticality, alert_threshold }));

  return {
    ok: true,
    rows,
    toInsert,
    summary: {
      total: rows.length,
      toAdd: toInsert.length,
      duplicates: count("duplicate"),
      invalid: count("invalid"),
      overLimit: count("over_limit"),
      existing: existing.length,
      limit,
    },
  };
}

module.exports = {
  MAX_IMPORT_ROWS,
  HEADER_ALIASES,
  mapHeader,
  nameKey,
  countryKey,
  isSameSupplier,
  validateRow,
  planImport,
};
