// The chart's shares (E4): by energy, not weight, and none where a macro isn't wholly known (E6).
import { expect, test } from "bun:test";
import { NutrientValues, type NutrientValue } from "@gramstock/nutrition-contract/values";
import { FoodId } from "@gramstock/shared/ids";
import { NutrientCode } from "@gramstock/shared/nutrient-code";
import { macroShares } from "../src/macro-chart.tsx";

const known = (avg: number): NutrientValue => ({ status: "known", range: { min: avg, avg, max: avg } });

function values(of: Partial<Record<NutrientCode, NutrientValue>>): NutrientValues {
  return NutrientValues.parse(Object.fromEntries(NutrientCode.options.map((code) => [code, of[code] ?? known(0)])));
}

test("each macro's share is of the energy, a gram of fat counting for more", () => {
  const shares = macroShares(values({ carbohydrate: known(9), protein: known(9), fat: known(8) }));
  expect(shares !== null && "slices" in shares ? shares.slices.map((slice) => [slice.code, slice.share]) : shares).toEqual([["carbohydrate", 0.25], ["protein", 0.25], ["fat", 0.5]]);
});

test("a macro known only in part leaves no chart, and is named", () => {
  const part: NutrientValue = { status: "at_least", range: { min: 1, avg: 1, max: 1 }, could_add: 5, missing: [FoodId.parse("01890000-0000-7000-8000-000000000000")] };
  expect(macroShares(values({ carbohydrate: known(9), protein: part }))).toEqual({ unknown: "protein" });
});

test("a dish without any of the three has no chart and nothing to say", () => {
  expect(macroShares(values({}))).toBeNull();
});
