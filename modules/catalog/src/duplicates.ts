// The deterministic part of the duplicate warning (B15): two names are the same if they have the same
// words after ignoring case, accents, punctuation and word order ("Butter, unsalted" and "Unsalted
// butter"). Near-misses ("Cumin" and "Cumin ground") need a matching rule the docs don't define yet;
// they are an open question in docs/features/b-foods/erd.md, so this does not guess at one.
import { foldedWords, foldText } from "@gramstock/shared/text";

/** What two names must share to count as the same: their folded words, sorted. A name with no words ("!!!") compares as its folded text. */
export function duplicateKey(name: string): string {
  const words = foldedWords(name).sort();
  return words.length > 0 ? words.join(" ") : foldText(name);
}
