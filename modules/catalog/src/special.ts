// B20: what the special categories are called when a household first gets them. After that the name is the household's.
import { SpecialCategory } from "@gramstock/catalog-contract/records";
import { foldText } from "@gramstock/shared/text";

const WORDS = {
  en: { fruit: ["Fruit", "Fruits"], vegetable: ["Vegetable", "Vegetables"] },
  nl: { fruit: ["Fruit"], vegetable: ["Groente", "Groenten"] },
} as const;

const wordsOf = (locale: string): Readonly<Record<SpecialCategory, readonly [string, ...string[]]>> => (new Intl.Locale(locale).language === "nl" ? WORDS.nl : WORDS.en);

/** The name a new one gets, in the household's language. */
export function specialName(special: SpecialCategory, locale: string): string {
  return wordsOf(locale)[special][0];
}

/** Whether a category of the household's with this name is meant as this one, and so is taken for it. */
export function isSpecialName(special: SpecialCategory, name: string, locale: string): boolean {
  return wordsOf(locale)[special].some((word) => foldText(word) === foldText(name));
}
