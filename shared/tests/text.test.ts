// Tests of text handling (L12, L13): NFC storage, case- and accent-blind folding, the scripts where
// marks must be kept, the known gap (ø), and splitting a name into folded words.
import { expect, test } from "bun:test";
import { exactFirst, foldedWords, foldText, normalizeText } from "../src/text.ts";

test("text is normalised to NFC and otherwise left as typed", () => {
  const decomposed = "e\u0301"; // e + combining acute
  expect(normalizeText(decomposed)).toBe("\u00e9");
  expect(normalizeText("Crème Brûlée")).toBe("Crème Brûlée");
});

test("folding ignores case", () => {
  expect(foldText("CUMIN")).toBe(foldText("cumin"));
  expect(foldText("Cumin")).toBe("cumin");
});

test("folding ignores accents, so 'creme' finds 'Crème'", () => {
  expect(foldText("Crème fraîche")).toBe("creme fraiche");
  expect(foldText("jalapeño")).toBe("jalapeno");
  expect(foldText("Ångström")).toBe("angstrom");
});

test("a precomposed and a decomposed accent fold to the same text", () => {
  expect(foldText("\u00e9")).toBe(foldText("e\u0301"));
});

test("German sharp s, ligatures and Greek final sigma fold like their plain letters", () => {
  expect(foldText("Straße")).toBe(foldText("STRASSE"));
  expect(foldText("ﬁsh")).toBe("fish");
  expect(foldText("ΟΔΟΣ")).toBe(foldText("οδος"));
  expect(foldText("Άλφα")).toBe("αλφα");
});

test("marks that carry meaning in other scripts are kept", () => {
  expect(foldText("हिन्दी")).toBe("हिन्दी");
  expect(foldText("й")).toBe("й");
  expect(foldText("한국어")).toBe("한국어");
});

test("known gap: letters that don't decompose are kept, so ø does not match o", () => {
  expect(foldText("Ørsted")).toBe("ørsted");
  expect(foldText("Ørsted")).not.toBe(foldText("Orsted"));
});

test("folding is idempotent", () => {
  for (const text of ["Crème Brûlée", "Straße", "हिन्दी", "ΆΛΦΑ", "東京タワー", ""]) {
    expect(foldText(foldText(text))).toBe(foldText(text));
  }
});

test("a name splits into folded words without punctuation or spaces", () => {
  expect(foldedWords("Cumin, Ground (Organic)")).toEqual(["cumin", "ground", "organic"]);
  expect(foldedWords("  Crème   fraîche ")).toEqual(["creme", "fraiche"]);
  expect(foldedWords("")).toEqual([]);
});

test("the same words in another order give the same set of words", () => {
  expect(foldedWords("Ground Cumin").sort()).toEqual(foldedWords("cumin, ground").sort());
});

test("numbers are words, also ones a word starts with", () => {
  expect(foldedWords("Tipo 00 flour, 5cl (1.5%)")).toEqual(["tipo", "00", "flour", "5cl", "1.5"]);
});

test("search results that are exactly what was typed come first, the rest in the order given", () => {
  const found = exactFirst(["Apple sauce", "Fish sauce", "Sauce"], " SAUCE ", (name) => [name]);
  expect(found).toEqual(["Sauce", "Apple sauce", "Fish sauce"]);
  expect(exactFirst(["Creme fraiche", "Crème"], "creme", (name) => [name])).toEqual(["Crème", "Creme fraiche"]);
  expect(exactFirst(["b", "a"], "", (name) => [name])).toEqual(["b", "a"]);
});
