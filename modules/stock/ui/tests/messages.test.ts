// Checks the compiler cannot make: a translation keeps the parameters of its English message (ERD section 13, rule 8).
// A message missing from another language is allowed (it falls back to English); one with other parameters is not.
import { expect, test } from "bun:test";
import en from "../messages/en.ts";
import nl from "../messages/nl.ts";
import { stockMessages, resources } from "../src/messages.ts";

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
  const t = stockMessages("nl");
  expect<string>(t("added", { count: 1, name: "Test" })).toBe("1 pak van Test toegevoegd.");
  expect<string>(t("added", { count: 2, name: "Test" })).toBe("2 pakken van Test toegevoegd.");
  expect<string>(stockMessages("en")("added", { count: 2, name: "Test" })).toBe("2 packages of Test added.");
});

test("the pseudo-locales keep every message's parameters, so they format like English", () => {
  for (const locale of ["en-XA", "en-XB"] as const) {
    for (const [key, message] of Object.entries(english)) {
      const made: Record<string, string> = resources[locale].stock;
      expect({ locale, key, parameters: parametersOf(made[key] ?? "") }).toEqual({ locale, key, parameters: parametersOf(message) });
    }
  }
});
