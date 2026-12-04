/**
 * Watchlist name matching. Every result is a POTENTIAL NAME MATCH, NOT A
 * DETERMINATION: a person confirms or dismisses each one.
 *
 * Rules (build plan, "Watchlist screening"):
 *   • compare words after dropping legal forms (Ltd, Pvt, Inc…) and generic
 *     business words (trading, group, international…);
 *   • a candidate must share at least one DISTINCTIVE word with the supplier:
 *     3+ characters (or containing a digit), not generic, and not so common
 *     across the lists that it identifies nothing (MAX_DOC_FREQ);
 *   • score = shared words / words in the longer name; keep ≥ MIN_SCORE;
 *   • at most MAX_MATCHES per supplier, best first, one per list entry.
 */

const { coreWords } = require("../names");

const MIN_SCORE = 0.5;
const MAX_MATCHES = 5;
/** A word on more than this many list names is too common to anchor a match. */
const MAX_DOC_FREQ = 150;

const GENERIC_WORDS = new Set([
  "the", "and", "of", "for", "de", "la", "le", "el", "du", "des", "y", "et", "und", "a", "an",
  "group", "groups", "holding", "holdings", "international", "intl", "global", "worldwide",
  "trading", "trade", "traders", "import", "export", "imports", "exports", "imp", "exp",
  "industries", "industry", "industrial", "enterprise", "enterprises", "general",
  "services", "service", "solutions", "products", "manufacturing", "manufacturers",
  "development", "investment", "investments", "management", "partners", "associates",
  "brothers", "bros", "sons", "new", "national", "united", "overseas", "commercial",
  "technology", "technologies", "tech", "systems", "logistics", "supply", "supplies",
  "agency", "agencies", "office", "branch", "factory", "works", "center", "centre",
  // Transliterated legal forms common on the Russian/CIS entries.
  "joint", "stock", "liability", "obshchestvo", "aktsionernoe", "otvetstvennostyu",
  "ogranichennoi", "ogranichennoy", "zakrytoe", "otkrytoe", "publichnoe", "ao", "pao", "ano",
  "nao", "too", "ip", "chastnoe", "predpriyatie", "kompaniya", "firma",
]);

function matchWords(name) {
  return [...new Set(coreWords(name).filter((w) => w.length >= 2 && !GENERIC_WORDS.has(w)))];
}

/**
 * Builds a word index over every name and alias of every entry.
 * @param {Array<{ id?:string, list_id:string, external_id:string, name:string,
 *                 aliases?:string[], programs?:string[], countries?:string[] }>} entries
 */
function buildIndex(entries) {
  const names = []; // { entry, name, words: Set }
  const postings = new Map(); // word → name indexes
  for (const entry of entries) {
    const all = [entry.name, ...(entry.aliases ?? [])].filter(Boolean);
    for (const name of new Set(all)) {
      const w = matchWords(name);
      if (w.length === 0) continue;
      const idx = names.length;
      names.push({ entry, name, words: new Set(w) });
      for (const word of w) {
        if (!postings.has(word)) postings.set(word, []);
        postings.get(word).push(idx);
      }
    }
  }
  return { names, postings };
}

function isDistinctive(word, index) {
  if (word.length < 3 && !/\d/.test(word)) return false;
  return (index.postings.get(word)?.length ?? 0) <= MAX_DOC_FREQ;
}

/**
 * @returns {Array<{ entry:object, matchedName:string, score:number, shared:string[] }>}
 */
function matchName(supplierName, index) {
  const sWords = matchWords(supplierName);
  if (sWords.length === 0) return [];

  const candidates = new Set();
  for (const w of sWords) {
    if (!isDistinctive(w, index)) continue;
    for (const idx of index.postings.get(w) ?? []) candidates.add(idx);
  }

  const bestByEntry = new Map();
  for (const idx of candidates) {
    const cand = index.names[idx];
    const shared = sWords.filter((w) => cand.words.has(w));
    if (!shared.some((w) => isDistinctive(w, index))) continue;
    const score = shared.length / Math.max(sWords.length, cand.words.size);
    // One shared word must carry most of both names (e.g. "Dialog Axiata"
    // vs "Dialog" is 0.5 and too weak; "Rosneft" vs "Rosneft" is 1).
    if (score < MIN_SCORE || (shared.length === 1 && score <= MIN_SCORE)) continue;
    const key = `${cand.entry.list_id}:${cand.entry.external_id}`;
    const prev = bestByEntry.get(key);
    if (!prev || score > prev.score) {
      bestByEntry.set(key, { entry: cand.entry, matchedName: cand.name, score: Math.round(score * 1000) / 1000, shared });
    }
  }

  return [...bestByEntry.values()]
    .sort((a, b) => b.score - a.score || a.matchedName.localeCompare(b.matchedName))
    .slice(0, MAX_MATCHES);
}

module.exports = {
  MIN_SCORE,
  MAX_MATCHES,
  MAX_DOC_FREQ,
  GENERIC_WORDS,
  matchWords,
  buildIndex,
  matchName,
};
