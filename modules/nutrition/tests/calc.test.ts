// The calculations as plain data: adding up (E6) and a category's range (B5, B5a).
import { expect, test } from "bun:test";
import type { NutrientValue } from "@gramstock/nutrition-contract/values";
import { FoodId, newId } from "@gramstock/shared/ids";
import { categoryFigures } from "../src/calc/category.ts";
import type { CategoryProduct } from "../src/calc/category.ts";
import { sum } from "../src/calc/sum.ts";

const known = (min: number, avg = min, max = avg): NutrientValue => ({ status: "known", range: { min, avg, max } });

test("ranges add end by end, and a missing piece makes the sum at least the rest", () => {
  const pesto = newId(FoodId);
  const oats = newId(FoodId);
  const unknown = (...missing: FoodId[]): NutrientValue => ({ status: "unknown", missing });
  expect(sum([known(100, 110, 120), known(50)])).toEqual(known(150, 160, 170));
  expect(sum([known(100), unknown(pesto)])).toEqual({ status: "at_least", range: { min: 100, avg: 100, max: 100 }, missing: [pesto] });
  expect(sum([unknown(pesto), unknown(oats), unknown(pesto)])).toEqual(unknown(pesto, oats));
});

const category = newId(FoodId);

function product(energy: number | null, options: { in_stock?: boolean; fibre?: number; rate?: number | null } = {}): CategoryProduct {
  const values = { ...(energy === null ? {} : { energy_kcal: energy }), ...(options.fibre === undefined ? {} : { fibre: options.fibre }) };
  return { id: newId(FoodId), in_stock: options.in_stock ?? false, values, rate: options.rate === undefined ? 1 : options.rate };
}

test("the range is over the products in stock", () => {
  const figures = categoryFigures(category, [product(510, { in_stock: true }), product(600, { in_stock: true }), product(400)]);
  expect(figures.values.energy_kcal).toEqual(known(510, 555, 600));
  expect(figures.sources.energy_kcal).toBe("in_stock");
  expect(figures.used).toHaveLength(2);
});

test("with nothing in stock it is over every product, and with no value anywhere it is unknown, naming the category", () => {
  const figures = categoryFigures(category, [product(400), product(510), product(600)]);
  expect(figures.values.energy_kcal).toMatchObject({ status: "known", range: { min: 400, max: 600 } });
  expect(figures.values.energy_kcal.status === "known" ? figures.values.energy_kcal.range.avg.toFixed(3) : "").toBe("503.333");
  expect(figures.sources.energy_kcal).toBe("all");
  expect(figures.values.protein).toEqual({ status: "unknown", missing: [category] });
  expect(figures.sources.protein).toBe("none");
});

test("one product in stock gives one value", () => {
  expect(categoryFigures(category, [product(510, { in_stock: true }), product(600)]).values.energy_kcal).toEqual(known(510));
});

test("a product without a nutrient is left out of that range, and named", () => {
  const lacking = product(600, { in_stock: true });
  const figures = categoryFigures(category, [product(510, { in_stock: true, fibre: 3 }), lacking]);
  expect(figures.values.fibre).toEqual(known(3));
  expect(figures.left_out.find((left) => left.food_id === lacking.id)).toMatchObject({ reason: "no_value" });
});

test("the fallback is chosen for each nutrient on its own", () => {
  const figures = categoryFigures(category, [product(510, { in_stock: true }), product(600, { fibre: 4 })]);
  expect(figures.sources).toMatchObject({ energy_kcal: "in_stock", fibre: "all" });
  expect(figures.values.fibre).toEqual(known(4));
  expect(figures.used).toHaveLength(2);
});

test("a product measured the other way counts through its density, and without one is left out", () => {
  // In a category of g, 100 ml at 0.8 g/ml is 80 g, so 100 kcal per 100 ml is 125 per 100 g.
  expect(categoryFigures(category, [product(100, { rate: 1.25 })]).values.energy_kcal).toEqual(known(125));
  const dense = product(100, { rate: null });
  const figures = categoryFigures(category, [dense]);
  expect(figures.values.energy_kcal).toEqual({ status: "unknown", missing: [category] });
  expect(figures.left_out).toEqual([{ reason: "no_density", food_id: dense.id }]);
});
