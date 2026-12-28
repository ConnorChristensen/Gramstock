// Text handling for names in any script (L12, L13; ERD section 13, rules 6): text is stored as typed but
// normalised to NFC, and search compares a "folded" form that ignores case and accents, so "creme"
// finds "Crème". No locale tables of our own: everything comes from the platform's Unicode data.
//
// Known gaps (L12):
//  - Accents are removed only from Latin and Greek letters. In other scripts the marks carry meaning
//    (Devanagari vowel signs, Cyrillic й) and are kept.
//  - Letters that don't decompose into a base letter and a mark (ø, ł, đ, æ) are kept as they are, so
//    "Ørsted" doesn't match "Orsted". We don't invent a mapping; one needs a named source.
//  - `foldedWords` relies on the runtime's word segmentation for scripts written without spaces
//    (Chinese, Japanese, Thai). How well that works differs by runtime and is not tested here.

/** Text as it is stored: Unicode normalised to NFC, otherwise exactly as typed. */
export function normalizeText(text: string): string {
  return text.normalize("NFC");
}

/** Combining marks that follow a Latin or Greek letter. */
const ACCENTS_ON_LATIN_OR_GREEK = /(?<=[\p{Script=Latin}\p{Script=Greek}])\p{M}+/gu;

/** The form searched and compared: case and accents ignored, NFC. Same input gives the same output, always. */
export function foldText(text: string): string {
  const withoutAccents = text.normalize("NFD").replace(ACCENTS_ON_LATIN_OR_GREEK, "").normalize("NFC");
  // Upper then lower case folds ß to ss, ligatures to letters and final sigma to sigma, which lower case alone doesn't.
  return withoutAccents.toUpperCase().toLowerCase();
}

/**
 * Search results with those that are exactly what was typed first, ignoring case and accents: a list cut short, or a long one,
 * never hides the thing named. Otherwise in the order given.
 */
export function exactFirst<T>(matches: readonly T[], typed: string, namesOf: (match: T) => readonly string[]): T[] {
  const wanted = foldText(typed.trim());
  const rank = (match: T) => (namesOf(match).some((name) => foldText(name) === wanted) ? 0 : 1);
  return matches.toSorted((a, b) => rank(a) - rank(b));
}

const wordSegmenter = new Intl.Segmenter("und", { granularity: "word" });

/** A word has a letter or a digit. Not the segmenter's `isWordLike`: under Bun it is false for "00" and "5cl". */
const HOLDS_A_WORD = /[\p{L}\p{N}]/u;

/** The folded words of a text, without punctuation or spaces, in the order they appear. */
export function foldedWords(text: string): string[] {
  return Array.from(wordSegmenter.segment(foldText(text)))
    .filter((part) => HOLDS_A_WORD.test(part.segment))
    .map((part) => part.segment);
}
