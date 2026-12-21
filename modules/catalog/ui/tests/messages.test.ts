// Checks the compiler cannot make: a translation keeps the parameters of its English message (ERD section 13, rule 8).
// A message missing from another language is allowed (it falls back to English); one with other parameters is not.
import { expect, test } from "bun:test";
import en from "../messages/en.ts";
import nl from "../messages/nl.ts";
import { catalogMessages } from "../src/messages.ts";

/** The argument names of an ICU message: `{name}`, `{count, plural, ...}`, also inside cases. */
function parametersOf(message: string): string[] {
  return [...new Set([...message.matchAll(/\{\s*([A-Za-z_][A-Za-z0-9_]*)\s*[,}]/g)].map((match) => match[1] ?? ""))].sort();
}

const languages: Record<string, Record<string, string>> = { nl };

test("every translation has the parameters of its English message", () => {
  for (const [language, messages] of Object.entries(languages)) {
    for (const [key, message] of Object.entries(messages)) {
      const english = Object.entries(en).find(([name]) => name === key)?.[1];
      expect({ language, key, known: english !== undefined }).toEqual({ language, key, known: true });
      expect({ language, key, parameters: parametersOf(message) }).toEqual({ language, key, parameters: parametersOf(english ?? "") });
    }
  }
});

test("messages come out in each language with the right plural and no global state", () => {
  const english = catalogMessages("en");
  const dutch = catalogMessages("nl");
  expect<string>(english("food_count", { count: 1 })).toBe("1 food");
  expect<string>(english("food_count", { count: 5 })).toBe("5 foods");
  expect<string>(dutch("food_count", { count: 1 })).toBe("1 product");
  expect<string>(dutch("food_count", { count: 5 })).toBe("5 producten");
  expect<string>(english("food_heading")).toBe("Your food list");
});
