// The plan's cases for the week's flags, and food groups from a category to a cooked batch.
import { describe, expect, test } from "bun:test";
import type { LimitCode } from "@gramstock/nutrition-contract/limits";
import type { NutrientValue } from "@gramstock/nutrition-contract/values";
import { LocalDate } from "@gramstock/shared/dates";
import { CookId, newId, PlanEntryId } from "@gramstock/shared/ids";
import { eachNutrient } from "../src/calc/figures.ts";
import { flagsOf } from "../src/calc/flags.ts";
import type { FlagDay } from "../src/calc/flags.ts";
import { newFixture, turnOn } from "./support.ts";

const known = (min: number, max = min): NutrientValue => ({ status: "known", range: { min, avg: (min + max) / 2, max } });
const PESTO = [newFixture().world.food("Test pesto")];
const atLeast = (min: number, could_add = 100) => ({ status: "at_least", range: { min, avg: min, max: min }, could_add, missing: PESTO }) satisfies NutrientValue;

function day(values: Partial<Record<keyof FlagDay["values"], NutrientValue>>, limits: Partial<Record<LimitCode, number>>, skipped = false): FlagDay {
  return { values: eachNutrient((code) => values[code] ?? known(0)), group: known(0), limits, skipped };
}

const stateOf = (days: FlagDay[], code: LimitCode) => flagsOf(days).find((flag) => flag.code === code)?.state;

describe("flags (F7)", () => {
  test("a share of energy that crosses the limit could go either way", () => {
    const [flag] = flagsOf([day({ saturated_fat: known(20, 25), energy_kcal: known(1800, 2000) }, { saturated_fat: 10 })]);
    expect(flag).toMatchObject({ state: "could_go_either_way", value: { min: 9, max: 12.5 } });
  });

  test("unknown is not low", () => {
    expect(stateOf([day({ salt: atLeast(5.4) }, { salt: 5 })], "salt")).toBe("not_met");
    expect(stateOf([day({ salt: atLeast(3) }, { salt: 5 })], "salt")).toBe("not_checked");
    expect(stateOf([day({ fibre: atLeast(26) }, { fibre: 25 })], "fibre")).toBe("met");
    expect(stateOf([day({ fat: known(70), energy_kcal: atLeast(1800, 900) }, { fat: 30 })], "fat")).toBe("not_checked");
  });

  test("met and not met stand while the most that could be missing doesn't change them", () => {
    expect(stateOf([day({ salt: atLeast(3, 1) }, { salt: 5 })], "salt")).toBe("met");
    expect(stateOf([day({ fibre: atLeast(10, 10) }, { fibre: 25 })], "fibre")).toBe("not_met");
    // Between 30 % and 33 % whatever is missing, and between 20 % and 23 %.
    expect(stateOf([day({ fat: atLeast(70, 7), energy_kcal: known(1900) }, { fat: 30 })], "fat")).toBe("not_met");
    expect(stateOf([day({ fat: atLeast(42, 6), energy_kcal: known(1900) }, { fat: 30 })], "fat")).toBe("met");
    const [flag] = flagsOf([day({ salt: atLeast(3, 4) }, { salt: 5 })]);
    expect(flag).toMatchObject({ state: "not_checked", value: { min: 3, max: 3 }, could_add: 4, missing: PESTO });
  });

  test("a range that crosses the limit without the missing values still could go either way", () => {
    expect(stateOf([day({ salt: { ...atLeast(3, 1), range: { min: 3, avg: 5, max: 7 } } }, { salt: 5 })], "salt")).toBe("could_go_either_way");
  });

  test("it is the average over the days that counts", () => {
    expect(stateOf([day({ salt: known(4) }, { salt: 5 }), day({ salt: known(7) }, { salt: 5 })], "salt")).toBe("not_met");
    expect(stateOf([day({ salt: known(3) }, { salt: 5 }), day({ salt: known(6) }, { salt: 5 })], "salt")).toBe("met");
  });

  test("a day with a skipped meal is left out, and a week of only those isn't checked", () => {
    expect(stateOf([day({ salt: known(4) }, { salt: 5 }), day({ salt: known(9) }, { salt: 5 }, true)], "salt")).toBe("met");
    expect(flagsOf([day({ salt: known(4) }, { salt: 5 }, true)])).toMatchObject([{ state: "not_checked", value: null }]);
  });
});

describe("fruit and vegetables", () => {
  test("a week counts them through a category, a sub-recipe and a cooked batch", async () => {
    const fixture = newFixture();
    await turnOn(fixture);
    const { world, nutrition, home } = fixture;
    const vegetables = world.food("Vegetable", { kind: "category", special: "vegetable" });
    const fruit = world.food("Fruit", { kind: "category", special: "fruit" });
    const [leek, apple, oats] = [world.food("Test leek"), world.food("Test apple"), world.food("Test oats")];
    world.put(vegetables, leek);
    world.put(fruit, apple);
    const sauce = world.recipe("Test sauce", [[vegetables, 300], [oats, 100]], { finished: 200 });
    const pie = world.recipe("Test pie", [[sauce.dish, 100], [apple, 100]], { finished: 200 });
    const cooked = await nutrition.prepareCook(home, { recipe_id: pie.id });
    // 100 g of sauce holds 150 g of vegetables; with 100 g of apple that is 250 g in 200 g of pie.
    expect(cooked).toMatchObject({ fruit_veg: { status: "known", range: { min: 125, max: 125 } } });
    const cook_id = newId(CookId);
    await nutrition.saveCook(home, { cook_id, nutrition: cooked });
    // Taken out of Fruit afterwards, the batch keeps what it was cooked with.
    world.members.delete(fruit);
    const meal = (served: Parameters<typeof nutrition.totals>[1]["days"][number]["meals"][number]["served"]) => ({ entry_id: newId(PlanEntryId), served, grams: 200 });
    const totals = await nutrition.totals(home, {
      days: [
        { person_id: home.person, date: LocalDate.parse("2026-03-04"), meals: [meal({ kind: "cook", cook_id, recipe_id: pie.id })] },
        { person_id: home.person, date: LocalDate.parse("2026-03-05"), meals: [meal({ kind: "recipe", recipe_id: pie.id })] },
      ],
    });
    expect(totals.days.map((each) => each.fruit_veg)).toMatchObject([{ range: { avg: 250 } }, { range: { avg: 150 } }]);
    expect(totals.weeks[0]?.flags.find((flag) => flag.code === "fruit_veg")).toMatchObject({ state: "not_met", limit: 400, value: { avg: 200 } });
  });
});
