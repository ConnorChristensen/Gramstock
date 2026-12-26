// E9a: reading the pasted boxes. Each row of the first table is a line as sites write them.
import { expect, test } from "bun:test";
import { noteOf, readLines } from "../src/paste/lines.ts";
import { readSteps } from "../src/paste/steps.ts";

function read(text: string) {
  const [line, ...more] = readLines(text);
  if (line?.kind !== "ingredient" || more.length > 0) {
    return expect.unreachable(`"${text}" is not one ingredient`);
  }
  return line;
}

const LINES: readonly (readonly [text: string, stated: string | null, name: string, note: string | null])[] = [
  ["250g bloem", "250 g", "bloem", null],
  ["1.5 kg potatoes, peeled", "1500 g", "potatoes", "peeled"],
  ["2 x 400 g tins chickpeas", "800 g", "chickpeas", "tins"],
  ["3 ripe bananas, mashed", null, "bananas", "ripe, mashed"],
  ["1/3 cup melted butter", null, "butter", "melted"],
  ["2 el olijfolie", null, "olijfolie", null],
  ["4 oz walnuts, chopped (optional)", null, "walnuts", "chopped"],
  ["▢ 1½ cups all-purpose flour", null, "all-purpose flour", null],
  ["200-250 g spinach", null, "spinach", null],
  ["1,000 g flour", null, "flour", null],
  ["a pinch of nutmeg", null, "nutmeg", "pinch"],
  ["salt, to taste", null, "salt", "to taste"],
  ["salt to taste", null, "salt", "to taste"],
  ["zout naar smaak", null, "zout", "naar smaak"],
  ["- 1,5 l Test stock", "1500 ml", "Test stock", null],
  ["• 0,125 kg Test sugar", "125 g", "Test sugar", null],
  ["1 1/2 liter Test stock", "1500 ml", "Test stock", null],
  ["200 g - 250 g spinach", null, "spinach", null],
  ["2 to 3 carrots", null, "carrots", null],
  ["2 à 3 wortels", null, "wortels", null],
  ["250g/9oz plain flour", "250 g", "plain flour", "9oz"],
  ["1 (400g) can tomatoes", null, "tomatoes", "can, 400g"],
  ["2 cloves garlic, finely chopped", null, "garlic", "cloves, finely chopped"],
  ["3 cloves", null, "cloves", null],
  ["1 large egg, beaten", null, "egg", "large, beaten"],
  ["peeled and chopped onions", null, "onions", "peeled, chopped"],
  ["2-inch piece ginger", null, "2-inch piece ginger", null],
  ["00 flour", null, "00 flour", null],
  ["1/3 l melk", null, "melk", null],
  ["0 g Test salt", null, "Test salt", null],
];

test.each(LINES)("%s", (text, stated, name, note) => {
  const line = read(text);
  expect([line.stated === null ? null : `${String(line.stated.amount)} ${line.stated.measure}`, line.name, noteOf(line, "name")]).toEqual([stated, name, note]);
  expect(line.text).toBe(text);
});

test("optional is a mark, wherever it stands", () => {
  for (const text of ["4 oz walnuts, chopped (optional)", "walnuts, optional", "Optional: walnuts", "eventueel walnoten", "walnuts (optional, chopped)"]) {
    expect(read(text).optional).toBe(true);
  }
  expect(read("walnuts").optional).toBe(false);
});

test("a line ending in a colon with no number is a heading; empty lines are nothing", () => {
  expect(readLines("For the sauce:\r\n\r\n▢\r\n100 g Test tomatoes\r\n2 things:")).toMatchObject([
    { kind: "heading", text: "For the sauce:" },
    { kind: "ingredient", text: "100 g Test tomatoes" },
    { kind: "ingredient", text: "2 things:" },
  ]);
});

test("blank lines separate steps, and without any each line is one; the text stays as pasted", () => {
  expect(readSteps("Heat to 350°F,\nthen wait.\r\n \r\n\r\nBake.\n")).toEqual({ steps: ["Heat to 350°F,\nthen wait.", "Bake."], by: "paragraphs" });
  expect(readSteps("\n1. Mix.\r\n2. Bake.\n\n")).toEqual({ steps: ["1. Mix.", "2. Bake."], by: "lines" });
  expect(readSteps("  \n ")).toEqual({ steps: [], by: "lines" });
});
