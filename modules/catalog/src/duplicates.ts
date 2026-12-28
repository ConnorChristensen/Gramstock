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

/** What makes two products the same one (B15). */
export interface ProductIdentity {
  readonly name: string;
  readonly measure: string;
  readonly brand: string | null;
  readonly package_size: number | null;
  readonly loose: boolean;
}

/** Case and extra spaces don't tell products apart; accents and punctuation do, unlike in the warning above. */
const plain = (text: string): string => text.trim().replace(/\s+/gu, " ").toLowerCase();

/** Equal for two products that can't both exist: name, brand, package size and measure, and among loose ones the name alone. */
export function productKey({ name, measure, brand, package_size, loose }: ProductIdentity): string {
  return JSON.stringify(loose ? [plain(name)] : [plain(name), plain(brand ?? ""), package_size, measure]);
}
