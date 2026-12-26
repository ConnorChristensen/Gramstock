// The nutrition boxes as pure functions.
import { expect, test } from "bun:test";
import { nutrientText, readNutrients, type NutrientValue } from "../src/nutrition-model.ts";

const kcal = { unit: "kcal", measure: "g", locale: "en" } as const;
const kj = { unit: "kJ", measure: "g", locale: "en" } as const;

test("a box left as it was keeps its value and source, also in kJ", () => {
  const saved: NutrientValue[] = [{ code: "energy_kcal", per_100: 370.5, source: "open_food_facts" }];
  const shown = nutrientText(saved[0], "energy_kcal", "kJ", "en");
  expect(shown).toBe("1550.2");
  expect(readNutrients({ energy_kcal: shown }, saved, kj).values).toEqual(saved);
});

test("energy typed in kJ is kept in kcal", () => {
  expect(readNutrients({ energy_kcal: "1000" }, [], kj).values).toEqual([{ code: "energy_kcal", per_100: 239.006, source: "label" }]);
});

test("more than a gram food can hold is refused in the box's unit, but not for millilitres", () => {
  expect(readNutrients({ energy_kcal: "3800", protein: "101" }, [], kj).errors).toEqual({ energy_kcal: { code: "nutrient_too_large", max: 3765.6 }, protein: { code: "nutrient_too_large", max: 100 } });
  expect(readNutrients({ protein: "101" }, [], { ...kcal, measure: "ml" }).errors).toEqual({});
});

test("what isn't a number with at most three decimals is refused", () => {
  for (const text of ["-1", "abc", "1.2345", "1,2,3"]) {
    expect(readNutrients({ protein: text }, [], kcal).errors.protein?.code).toBe("nutrient_invalid");
  }
});

test("a suggested value that 100 g can't hold is refused, not saved", () => {
  const suggested: NutrientValue[] = [{ code: "protein", per_100: 250, source: "open_food_facts" }];
  expect(readNutrients({}, [], kcal, suggested)).toEqual({ values: [], errors: { protein: { code: "nutrient_too_large", max: 100 } } });
});

test("a looked-up value that is typed over becomes manual", () => {
  const saved: NutrientValue[] = [{ code: "protein", per_100: 3, source: "open_food_facts" }];
  expect(readNutrients({ protein: "4" }, saved, kcal).values).toEqual([{ code: "protein", per_100: 4, source: "manual" }]);
});
