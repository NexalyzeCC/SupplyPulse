/**
 * Minimal CSV parser (RFC 4180 quoting) for supplier imports — no library.
 * Handles quoted fields with commas, newlines and "" escapes, CRLF/LF/CR
 * line endings, a UTF-8 BOM, and comma / semicolon / tab delimiters (Excel
 * in many locales saves "CSV" with semicolons). Blank lines are dropped.
 */

const DELIMITERS = [",", ";", "\t"];

/** Picks the delimiter that splits the header line (outside quotes) most. */
function detectDelimiter(text) {
  const counts = new Map(DELIMITERS.map((d) => [d, 0]));
  let inQuotes = false;
  for (const ch of text) {
    if (ch === '"') inQuotes = !inQuotes;
    else if (!inQuotes && (ch === "\n" || ch === "\r")) break;
    else if (!inQuotes && counts.has(ch)) counts.set(ch, counts.get(ch) + 1);
  }
  let best = ",";
  for (const d of DELIMITERS) if (counts.get(d) > counts.get(best)) best = d;
  return best;
}

/**
 * @param {string} input
 * @returns {{ rows: string[][], delimiter: string }} rows[i][j] = raw cell text
 */
function parseCsv(input) {
  const text = String(input ?? "").replace(/^﻿/, "");
  const delimiter = detectDelimiter(text);
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;
  let fieldStarted = false; // distinguishes `""` (empty quoted) from nothing

  const endField = () => {
    row.push(field);
    field = "";
    fieldStarted = false;
  };
  const endRow = () => {
    endField();
    if (row.some((c) => c.trim() !== "")) rows.push(row);
    row = [];
  };

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"' && !fieldStarted && field === "") {
      inQuotes = true;
      fieldStarted = true;
    } else if (ch === delimiter) {
      endField();
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      endRow();
    } else {
      field += ch;
      fieldStarted = true;
    }
  }
  if (field !== "" || fieldStarted || row.length > 0) endRow();

  return { rows, delimiter };
}

module.exports = { parseCsv, detectDelimiter };
