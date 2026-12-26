import { describe, expect, test } from "bun:test";
import type { NutrientValue } from "@gramstock/nutrition-contract/values";
import { LocalDate } from "@gramstock/shared/dates";
import { FoodId, newId } from "@gramstock/shared/ids";
import { eachNutrient } from "../src/calc/figures.ts";
import { judge } from "../src/calc/judge.ts";
import { mixOf, weekNutrient } from "../src/calc/week.ts";

const food = newId(FoodId);
const known = (min: number, max = min, avg = (min + max) / 2): NutrientValue => ({ status: "known", range: { min, avg, max } });
const atLeast = (value: number): NutrientValue => ({ status: "at_least", range: { min: value, avg: value, max: value }, missing: [food] });
const usual = { on_target_percent: 10, close_percent: 20 };
const wide = { on_target_percent: 5, close_percent: 30 };

const mark = (status: "on" | "close" | "off", side: "over" | "under" | null = null, could_be = false) => ({ status, side, could_be });
const missing = { status: "data_missing" as const, missing: [food] };

describe("marks (F6)", () => {
  test("against a target of 2,000", () => {
    const of = (value: NutrientValue) => judge(value, 2000, "target", usual);
    expect(of(known(1960, 2130))).toEqual(mark("on"));
    expect(of(known(1750, 2050, 1900))).toEqual(mark("on", null, true));
    expect(of(known(2300))).toEqual(mark("close", "over"));
    expect(of(known(2500))).toEqual(mark("off", "over"));
    expect(of(atLeast(1600))).toEqual(missing);
    expect(of(atLeast(2500))).toEqual(mark("off", "over"));
    expect(of({ status: "unknown", missing: [food] })).toEqual(missing);
  });

  test("with a person's own percentages", () => {
    const of = (value: number) => judge(known(value), 2000, "target", wide);
    expect(of(2150)).toEqual(mark("close", "over"));
    expect(of(2500)).toEqual(mark("close", "over"));
    expect(of(2700)).toEqual(mark("off", "over"));
  });

  test("a boundary counts as inside, whatever adding up did to the last digit", () => {
    expect(judge(known(2200.0000000001), 2000, "target", usual)).toEqual(mark("on"));
    expect(judge(known(2400), 2000, "target", usual)).toEqual(mark("close", "over"));
    expect(judge(known(1600), 2000, "target", usual)).toEqual(mark("close", "under"));
  });

  test("a minimum is only missed from below, a limit only from above", () => {
    expect(judge(known(150), 100, "min", usual)).toEqual(mark("on"));
    expect(judge(known(85), 100, "min", usual)).toEqual(mark("close", "under"));
    expect(judge(atLeast(100), 100, "min", usual)).toEqual(mark("on"));
    expect(judge(atLeast(85), 100, "min", usual)).toEqual(missing);
    expect(judge(known(10), 100, "max", usual)).toEqual(mark("on"));
    expect(judge(known(130), 100, "max", usual)).toEqual(mark("off", "over"));
  });
});

describe("the week (F6, F6a)", () => {
  const day = (date: string, energy: NutrientValue, target = 2000) => ({
    date: LocalDate.parse(date),
    values: eachNutrient(() => energy),
    targets: { energy_kcal: target },
  });

  test("averages the complete days, and names the incomplete one", () => {
    const week = weekNutrient("energy_kcal", [day("2026-03-02", known(2000)), day("2026-03-03", known(1900, 2100)), day("2026-03-04", atLeast(900))], usual);
    expect(week).toMatchObject({ days: 2, average: { min: 1950, avg: 2000, max: 2050 }, target: 4000, average_target: 2000, left_out: ["2026-03-04"], could_be_over: true });
  });

  test("each day counts against its own target, and a day without one isn't compared", () => {
    const week = weekNutrient("energy_kcal", [day("2026-03-02", known(2000), 1800), day("2026-03-03", known(2000), 2200), { ...day("2026-03-04", known(500)), targets: {} }], usual);
    expect(week).toMatchObject({ days: 2, target: 4000, total: { min: 4000, avg: 4000, max: 4000 } });
    expect(week.mark).toEqual(mark("on"));
  });

  test("without a target there are numbers and no mark", () => {
    expect(weekNutrient("energy_kcal", [{ ...day("2026-03-02", known(2000)), targets: {} }], usual)).toMatchObject({ days: 1, target: null, mark: null, could_be_over: false });
  });

  test("with no complete day, the mark says the data is missing", () => {
    expect(weekNutrient("energy_kcal", [day("2026-03-02", atLeast(100))], usual)).toMatchObject({ days: 0, total: null, mark: missing });
  });

  test("the mix is each one's share of the grams of the three", () => {
    expect(mixOf(25, 50, 25)).toEqual({ protein: 0.25, carbohydrate: 0.5, fat: 0.25 });
    expect(mixOf(25, null, 25)).toBeNull();
  });
});
