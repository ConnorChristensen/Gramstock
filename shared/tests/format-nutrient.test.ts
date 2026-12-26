import { expect, test } from "bun:test";
import { formatNutrient } from "../src/format-nutrient.ts";

test("energy is whole, in kcal or converted to kJ", () => {
  expect(formatNutrient(510.4, "kcal", "en")).toBe("510 kcal");
  expect(formatNutrient(100, "kJ", "en")).toBe("418 kJ");
  expect(formatNutrient(1234, "kcal", "nl")).toBe("1.234 kcal");
});

test("grams have one decimal and salt two, with the locale's decimal mark", () => {
  expect(formatNutrient(5.24, "g", "en")).toBe("5.2 g");
  expect(formatNutrient(0.125, "salt", "en")).toBe("0.13 g");
  expect(formatNutrient(5.24, "g", "nl")).toBe("5,2 g");
});

test("0 is a figure", () => {
  expect(formatNutrient(0, "g", "en")).toBe("0 g");
});

test("a range keeps both ends", () => {
  expect(formatNutrient({ min: 510, max: 600 }, "kcal", "en")).toBe("510–600 kcal");
  expect(formatNutrient({ min: 100, max: 200 }, "kJ", "en")).toBe("418–837 kJ");
});

test("a range with equal ends is that figure", () => {
  expect(formatNutrient({ min: 5, max: 5 }, "g", "en")).toBe("5 g");
});
