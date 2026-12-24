// Checks the compiler cannot make: a translation keeps the parameters of its English message (ERD section 13, rule 8).
// A message missing from another language is allowed (it falls back to English); one with other parameters is not.
import { expect, test } from "bun:test";
import en from "../messages/en.ts";
import nl from "../messages/nl.ts";
import { recipesMessages, resources } from "../src/messages.ts";

/** The argument names of an ICU message: `{name}`, `{count, plural, ...}`, also inside cases. */
function parametersOf(message: string): string[] {
  return [...new Set([...message.matchAll(/\{\s*([A-Za-z_][A-Za-z0-9_]*)\s*[,}]/g)].map((match) => match[1] ?? ""))].sort();
}

const english: Record<string, string> = en;
const dutch: Record<string, string> = nl;

test("every translation has the parameters of its English message", () => {
  for (const [key, message] of Object.entries(dutch)) {
    const original = english[key];
    expect({ key, known: original !== undefined }).toEqual({ key, known: true });
    expect({ key, parameters: parametersOf(message) }).toEqual({ key, parameters: parametersOf(original ?? "") });
  }
});

test("Dutch has every message English has, so nothing falls back to English", () => {
  expect(Object.keys(english).filter((key) => dutch[key] === undefined)).toEqual([]);
});

test("plurals follow each language", () => {
  expect<string>(recipesMessages("en")("problems_bar", { count: 1 })).toBe("Can't save yet: 1 thing to put right.");
  expect<string>(recipesMessages("nl")("problems_bar", { count: 2 })).toBe("Nog niet op te slaan: 2 dingen te herstellen.");
});

test("the pseudo-locales keep every message's parameters, so they format like English", () => {
  for (const locale of ["en-XA", "en-XB"] as const) {
    for (const [key, message] of Object.entries(english)) {
      const made: Record<string, string> = resources[locale].recipes;
      expect({ locale, key, parameters: parametersOf(made[key] ?? "") }).toEqual({ locale, key, parameters: parametersOf(message) });
    }
  }
});
