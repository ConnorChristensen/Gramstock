// The calculations as plain data: adding up (E6) and a category's range (B5, B5a).
import { expect, test } from "bun:test";
import type { NutrientValue, NutrientValues } from "@gramstock/nutrition-contract/values";
import { FoodId, newId } from "@gramstock/shared/ids";
import type { NutrientCode } from "@gramstock/shared/nutrient-code";
import { categoryFigures } from "../src/calc/category.ts";
import type { CategoryProduct } from "../src/calc/category.ts";
import { eachNutrient } from "../src/calc/figures.ts";
import { EXACT, recipeFigures, spreadOf } from "../src/calc/recipe.ts";
import type { Figures } from "../src/calc/recipe.ts";
import { sum } from "../src/calc/sum.ts";
import { partValue } from "../src/calc/template.ts";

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
  const exactly = (value: number) => ({ min: value, avg: value, max: value });
  const values = { ...(energy === null ? {} : { energy_kcal: exactly(energy) }), ...(options.fibre === undefined ? {} : { fibre: exactly(options.fibre) }) };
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

const figured = (id: FoodId, values: Partial<Record<NutrientCode, NutrientValue>>, options: { generic?: boolean } = {}): Figures => {
  const all: NutrientValues = eachNutrient<NutrientValue>((code) => values[code] ?? { status: "unknown", missing: [id] });
  return { values: all, accuracy: EXACT, spreads: options.generic === true ? new Map([[id, spreadOf(all)]]) : new Map(), group: known(0), guessed: [] };
};

test("a recipe is per 100 g of its finished weight, and a category's width is carried up through sub-recipes (E1a, E4, E5)", () => {
  const oats = newId(FoodId);
  const chocolate = newId(FoodId);
  const water = newId(FoodId);
  const sauce = recipeFigures(
    [
      { amount: 200, figures: figured(oats, { energy_kcal: known(350), fibre: known(10) }) },
      { amount: 100, figures: figured(chocolate, { energy_kcal: known(500, 550, 600) }, { generic: true }) },
    ],
    400,
    false,
  );
  expect(sauce.values.energy_kcal).toEqual(known(300, 312.5, 325));
  expect(sauce.spreads.get(chocolate)?.energy_kcal).toBe(25);
  // One ingredient lacks fibre: the known part, naming it (E6).
  expect(sauce.values.fibre).toEqual({ status: "at_least", range: { min: 5, avg: 5, max: 5 }, missing: [chocolate] });

  const outer = recipeFigures(
    [
      { amount: 100, figures: recipeFigures([{ amount: 100, figures: figured(chocolate, { energy_kcal: known(300, 312.5, 325) }, { generic: true }) }], 100, false) },
      { amount: 100, figures: figured(water, { energy_kcal: known(0) }) },
    ],
    200,
    true,
  );
  expect(outer.values.energy_kcal).toEqual(known(150, 156.25, 162.5));
  expect(outer.spreads.get(chocolate)?.energy_kcal).toBe(12.5);
  expect(outer.accuracy.weight_estimated).toBe(true);
});

test("a template's part takes the smallest, the largest and the mean of its foods (E12)", () => {
  const each = [20, 30, 70].map((energy) => ({ amount: 100, figures: figured(newId(FoodId), { energy_kcal: known(energy) }) }));
  const part = { min_count: 2, max_count: 2, stocked: each, others: [], stands_for: category };
  expect(partValue(part, "energy_kcal")).toEqual(known(50, 80, 100));
  const lacking = newId(FoodId);
  // Nothing is made up for the food without a value: it can only lower the least, and is named.
  expect(partValue({ ...part, stocked: [...each.slice(0, 1), { amount: 100, figures: figured(lacking, {}) }] }, "energy_kcal")).toEqual({ status: "at_least", range: { min: 20, avg: 20, max: 20 }, missing: [lacking] });
  expect(partValue({ ...part, stocked: [] }, "energy_kcal")).toEqual({ status: "unknown", missing: [category] });
  expect(partValue({ ...part, stocked: [], min_count: 0 }, "energy_kcal")).toEqual(known(0));
  // Up to the maximum of what is in the house; short of the minimum, the rest is any other food it allows.
  expect(partValue({ ...part, min_count: 0, max_count: 3, stocked: each.slice(0, 1) }, "energy_kcal")).toEqual(known(20));
  expect(partValue({ ...part, max_count: 3, stocked: each.slice(0, 1), others: each.slice(1) }, "energy_kcal")).toEqual(known(50, 70, 90));
});
