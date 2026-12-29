import { expect, test } from "bun:test";
import { LIMITS } from "@gramstock/nutrition-contract/limits";
import { GUIDELINE } from "../src/data/guideline.ts";

test("the built-in guideline has WHO's five rules, each with a source", () => {
  expect(GUIDELINE.rules.map((rule) => [rule.limit, LIMITS[rule.limit].kind, rule.amount, LIMITS[rule.limit].unit])).toEqual([
    ["salt", "max", 5, "absolute"],
    ["saturated_fat", "max", 10, "percent_energy"],
    ["fat", "max", 30, "percent_energy"],
    ["fibre", "min", 25, "absolute"],
    ["fruit_veg", "min", 400, "absolute"],
  ]);
  for (const rule of GUIDELINE.rules) {
    expect(GUIDELINE.sources.map((source) => source.url)).toContain(rule.source);
  }
});
