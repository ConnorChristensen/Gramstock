// The calculations as plain data: adding up (E6) and a category's range (B5, B5a).
import { expect, test } from "bun:test";
import type { NutrientValue, NutrientValues } from "@gramstock/nutrition-contract/values";
import { Density } from "@gramstock/shared/amounts/density";
import { FoodId, newId } from "@gramstock/shared/ids";
import type { NutrientCode } from "@gramstock/shared/nutrient-code";
import { boundsOf, weightPer100 } from "../src/calc/bounds.ts";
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
  const lacks = (food: FoodId, could_add: number): NutrientValue => ({ status: "at_least", range: { min: 0, avg: 0, max: 0 }, could_add, missing: [food] });
  expect(sum([known(100), lacks(pesto, 9)])).toEqual({ status: "at_least", range: { min: 100, avg: 100, max: 100 }, could_add: 9, missing: [pesto] });
  expect(sum([lacks(pesto, 9), lacks(oats, 2), lacks(pesto, 1)])).toEqual({ status: "at_least", range: { min: 0, avg: 0, max: 0 }, could_add: 12, missing: [pesto, oats] });
  // What can't be calculated at all has no bound.
  expect(sum([known(100), unknown(pesto)])).toEqual(unknown(pesto));
});

const category = newId(FoodId);

function product(energy: number | null, options: { in_stock?: boolean; fibre?: number} = {}): CategoryProduct {
  const exactly = (value: number) => ({ min: value, avg: value, max: value });
  const values = { ...(energy === null ? {} : { energy_kcal: exactly(energy) }), ...(options.fibre === undefined ? {} : { fibre: exactly(options.fibre) }) };
  return { id: newId(FoodId), in_stock: options.in_stock ?? false, values, assumed: false };
}

test("the range is over the products in stock", () => {
  const figures = categoryFigures(category, [product(510, { in_stock: true }), product(600, { in_stock: true }), product(400)]);
  expect(figures.values.energy_kcal).toEqual(known(510, 555, 600));
  expect(figures.sources.energy_kcal).toBe("in_stock");
  expect(figures.used).toHaveLength(2);
});

test("with nothing in stock it is over every product, and with no value anywhere it is only bounded, naming the category", () => {
  const figures = categoryFigures(category, [product(400), product(510), product(600)]);
  expect(figures.values.energy_kcal).toMatchObject({ status: "known", range: { min: 400, max: 600 } });
  expect(figures.values.energy_kcal.status === "known" ? figures.values.energy_kcal.range.avg.toFixed(3) : "").toBe("503.333");
  expect(figures.sources.energy_kcal).toBe("all");
  expect(figures.values.protein).toEqual({ status: "at_least", range: { min: 0, avg: 0, max: 0 }, could_add: 100, missing: [category] });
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

const figured = (id: FoodId, values: Partial<Record<NutrientCode, NutrientValue>>, options: { generic?: boolean } = {}): Figures => {
  const all: NutrientValues = eachNutrient<NutrientValue>((code) => values[code] ?? { status: "at_least", range: { min: 0, avg: 0, max: 0 }, could_add: 100, missing: [id] });
  return { values: all, accuracy: EXACT, spreads: options.generic === true ? new Map([[id, spreadOf(all)]]) : new Map(), gaps: new Map(), group: known(0) };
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
  // One ingredient lacks fibre: the known part, what it could add, and its name (E6).
  expect(sauce.values.fibre).toEqual({ status: "at_least", range: { min: 5, avg: 5, max: 5 }, could_add: 25, missing: [chocolate] });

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
  // The food without a value adds nothing to the lowest and may add up to its bound to the highest, and is named.
  expect(partValue({ ...part, stocked: [...each.slice(0, 1), { amount: 100, figures: figured(lacking, {}) }] }, "energy_kcal")).toEqual({ status: "at_least", range: { min: 20, avg: 20, max: 20 }, could_add: 100, missing: [lacking] });
  expect(partValue({ ...part, stocked: [] }, "energy_kcal")).toEqual({ status: "unknown", missing: [category] });
  expect(partValue({ ...part, stocked: [], min_count: 0 }, "energy_kcal")).toEqual(known(0));
  // Up to the maximum of what is in the house; short of the minimum, the rest is any other food it allows.
  expect(partValue({ ...part, min_count: 0, max_count: 3, stocked: each.slice(0, 1) }, "energy_kcal")).toEqual(known(20));
  expect(partValue({ ...part, max_count: 3, stocked: each.slice(0, 1), others: each.slice(1) }, "energy_kcal")).toEqual(known(50, 70, 90));
});

test("the most a food without a value could hold is its weight, narrowed by what is known of it (E6)", () => {
  const exactly = (value: number) => ({ min: value, avg: value, max: value });
  expect(boundsOf(100)).toEqual({ energy_kcal: 900, protein: 100, carbohydrate: 100, fat: 100, fibre: 100, sugars: 100, saturated_fat: 100, salt: 100 });
  // The decision's flour: 100 less 81 g that are known, and 5 g for rounded labels.
  expect(boundsOf(100, { protein: exactly(10), carbohydrate: exactly(70), fat: exactly(1) })).toMatchObject({ fibre: 24, salt: 24, sugars: 70, saturated_fat: 1, energy_kcal: 900 });
  expect(boundsOf(100, { fat: exactly(99) })).toMatchObject({ protein: 6, sugars: 6 });
  expect(boundsOf(100, { carbohydrate: exactly(100) })).toMatchObject({ protein: 5 });
});

test("a food in ml is bounded by its weight: its density, or 1.5 g/ml (E6)", () => {
  expect(weightPer100("g")).toBe(100);
  expect(weightPer100("ml")).toBe(150);
  expect(weightPer100("ml", Density.parse(920))).toBeCloseTo(92);
  expect(boundsOf(weightPer100("ml"))).toMatchObject({ protein: 150, energy_kcal: 900 });
});
