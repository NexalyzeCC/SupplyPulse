/**
 * Company-name normalisation shared by the CSV import (duplicate detection)
 * and watchlist screening (name matching).
 */

// Legal-form words ("Acme Pvt Ltd" = "Acme Limited").
const LEGAL_WORDS = new Set([
  "ltd", "limited", "pvt", "private", "plc", "inc", "incorporated", "llc", "llp",
  "co", "company", "corp", "corporation", "gmbh", "ag", "sa", "srl", "bv", "nv",
  "pte", "pty", "sdn", "bhd", "lda", "spa", "jsc", "ojsc", "pjsc", "cjsc", "ooo",
  "oao", "zao", "tov", "fze", "fzco", "fzc", "fzllc", "dmcc", "est", "establishment",
  "kg", "kft", "sro", "as", "ab", "oy", "aps", "sas", "sarl", "spa", "srl", "bhd",
  "tbk", "pt", "cv", "jv", "sl", "slu", "lp", "lc",
]);

/** "Café Ünited & Sons" → "cafe united and sons" (accents and punctuation dropped). */
function normalizeName(name) {
  return String(name ?? "")
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function words(name) {
  const n = normalizeName(name);
  return n ? n.split(" ") : [];
}

/** Words with legal-form words removed (all of them kept if nothing else is left). */
function coreWords(name) {
  const all = words(name);
  const core = all.filter((w) => !LEGAL_WORDS.has(w));
  return core.length ? core : all;
}

module.exports = { LEGAL_WORDS, normalizeName, words, coreWords };
