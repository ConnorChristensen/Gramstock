import { describe, expect, test } from "bun:test";
import type { TargetNutrient } from "@gramstock/nutrition-contract/nutrients";
import type { NutrientValue } from "@gramstock/nutrition-contract/values";
import { FoodId, newId, PlanEntryId } from "@gramstock/shared/ids";
import { balance } from "../src/calc/portions.ts";
import type { PortionMeal } from "../src/calc/portions.ts";
import { eachNutrient } from "../src/calc/figures.ts";

const exact = (value: number): NutrientValue => ({ status: "known", range: { min: value, avg: value, max: value } });

/** Per 100 g: kcal, protein, carbs, fat. */
const A = [100, 5, 15, 2] as const;
const B = [200, 20, 10, 9] as const;
const C = [150, 3, 30, 2] as const;

function meal(per100: readonly [number, number, number, number], options: { grams?: number; fixed?: boolean; share?: number; entry_id?: PlanEntryId } = {}): PortionMeal {
  const [kcal, protein, carbs, fat] = per100;
  const values = { ...eachNutrient(() => exact(0)), energy_kcal: exact(kcal), protein: exact(protein), carbohydrate: exact(carbs), fat: exact(fat) };
  return { entry_id: options.entry_id ?? newId(PlanEntryId), grams: options.grams ?? 0, fixed: options.fixed ?? false, share: options.share ?? null, values };
}

const ALL = { energy_kcal: 2000, protein: 120, carbohydrate: 250, fat: 60 };

function sized(meals: readonly PortionMeal[], targets: Partial<Record<TargetNutrient, number>>, skipped = 0) {
  const result = balance(meals, targets, 10, skipped);
  if (result.status !== "balanced") {
    return result.status;
  }
  return meals.filter((each) => !each.fixed).map((each) => result.grams.get(each.entry_id));
}

/** One meal of 100 g that gives what is fixed: 800 kcal, 30, 100, 30. */
const given = meal([800, 30, 100, 30], { grams: 100, fixed: true });

describe("automatic portions (F3)", () => {
  test.each([
    ["one meal and energy", [meal(A)], { energy_kcal: 2000 }, [2000]],
    ["one meal and all four", [meal(A)], ALL, [2040]],
    ["two meals and energy", [meal(A), meal(B)], { energy_kcal: 2000 }, [1000, 500]],
    ["two meals and all four", [meal(A), meal(B)], ALL, [1420, 290]],
    ["three meals", [meal(A), meal(B), meal(C)], ALL, [530, 420, 430]],
    ["a fixed meal", [meal(A), meal(B), given], ALL, [820, 200]],
    ["a fixed meal over the target", [meal(A), meal([2100, 0, 0, 0], { grams: 100, fixed: true })], ALL, [10]],
    ["going over protein pulls down", [meal(B)], { energy_kcal: 2000, protein: 50 }, [400]],
    ["a high protein target", [meal(A), meal(B)], { energy_kcal: 2000, protein: 180 }, [550, 730]],
  ] as const)("%s", (_name, meals, targets, grams) => {
    expect(sized(meals, targets)).toEqual([...grams]);
  });

  test("don't depend on the order of the meals", () => {
    const meals = [meal(A), meal(B), meal(C)];
    expect(sized(meals.toReversed(), ALL)).toEqual([430, 420, 530]);
  });

  test("need an energy target", () => {
    expect(sized([meal(A)], { protein: 100 })).toBe("no_energy_target");
  });

  test("leave a meal with no energy as it was", () => {
    expect(sized([meal(A), meal([0, 0, 0, 0], { grams: 250 })], { energy_kcal: 2000 })).toEqual([2000, undefined]);
  });

  /** `of`, with some of one nutrient possibly missing, per 100 g. */
  const lacking = (of: PortionMeal, code: TargetNutrient, could_add: number, food: FoodId): PortionMeal => {
    const value = of.values[code];
    const range = value.status === "unknown" ? { min: 0, avg: 0, max: 0 } : value.range;
    return { ...of, values: { ...of.values, [code]: { status: "at_least", range, could_add, missing: [food] } } };
  };

  test("balance on what is known while what could be missing, at those grams, counts as on target", () => {
    const pesto = newId(FoodId);
    const done = meal(A, { grams: 100, fixed: true });
    // 100 g of it could hold 12 g of protein: 10 % of the 120 g aimed for.
    expect(balance([meal(B), lacking(done, "protein", 12, pesto)], ALL, 10).status).toBe("balanced");
    const short = lacking(done, "protein", 13, pesto);
    expect(balance([meal(B), short], ALL, 10)).toEqual({ status: "unknown_value", lacking: [{ entry_id: short.entry_id, codes: ["protein"], missing: [pesto] }] });
    // A person who counts 20 % as on target, and one without a protein target.
    expect(balance([meal(B), short], ALL, 20).status).toBe("balanced");
    expect(balance([meal(B), short], { energy_kcal: 2000 }, 10).status).toBe("balanced");
  });

  test("don't balance around a meal whose energy isn't known at all", () => {
    const pesto = newId(FoodId);
    const blank = lacking(meal([0, 0, 0, 0]), "energy_kcal", 900, pesto);
    expect(balance([meal(A), blank], { energy_kcal: 2000 }, 10)).toEqual({ status: "unknown_value", lacking: [{ entry_id: blank.entry_id, codes: ["energy_kcal"], missing: [pesto] }] });
  });
});

const ENERGY = { energy_kcal: 2000 };

/** Breakfast, lunch and dinner 30 % each, snacks 10 %. */
const breakfast = meal(A, { share: 0.3 });
const lunch = meal(B, { share: 0.3 });
const dinner = meal(C, { share: 0.3 });
const snack = meal(A, { share: 0.1 });
const typedLunch = meal(B, { share: 0.3, grams: 400, fixed: true });

describe("meal shares and skipped meals (F2a, F3a)", () => {
  test.each([
    ["all four meals", [breakfast, lunch, dinner, snack], ENERGY, 0, [600, 300, 400, 200]],
    ["all four meals and all four targets", [breakfast, lunch, dinner, snack], ALL, 0, [600, 320, 390, 200]],
    ["dinner skipped", [breakfast, lunch, snack], ENERGY, 0.3, [600, 300, 200]],
    ["dinner skipped, all four targets", [breakfast, lunch, snack], ALL, 0.3, [620, 280, 200]],
    ["dinner left empty", [breakfast, lunch, snack], ENERGY, 0, [860, 430, 290]],
    ["lunch typed and dinner skipped", [breakfast, typedLunch, snack], ENERGY, 0.3, [450, 150]],
    ["breakfast and lunch skipped", [dinner, snack], ENERGY, 0.6, [400, 200]],
  ] as const)("%s", (_name, meals, targets, skipped, grams) => {
    expect(sized(meals, targets, skipped)).toEqual([...grams]);
  });

  test("with no shares set, a skipped part of the day still lowers the targets", () => {
    expect(sized([meal(A)], ENERGY, 0.25)).toEqual([1500]);
  });

  test("a meal with share 0 keeps its grams and counts as fixed", () => {
    expect(sized([meal(A, { share: 0.5 }), meal(B, { share: 0, grams: 200 })], ENERGY)).toEqual([1600, undefined]);
  });

  test("nothing is sized when the whole day is skipped", () => {
    expect(sized([meal(A)], ENERGY, 1)).toEqual([undefined]);
  });
});
