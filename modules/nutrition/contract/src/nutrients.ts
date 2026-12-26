// The nutrients Gramstock knows (`nutrition_nutrient`, B ERD): a list built into the program, not a table anyone edits. Their
// names are translated by the screens (L8), so only codes, units and order are here.
import { z } from "zod";
import { makeUnit } from "@gramstock/shared/amounts/shared";
import { NutrientCode } from "@gramstock/shared/nutrient-code";

export const NutrientUnit = z.enum(["kcal", "g", "mg", "µg"]);
export type NutrientUnit = z.infer<typeof NutrientUnit>;

export interface Nutrient {
  readonly code: NutrientCode;
  readonly unit: NutrientUnit;
  readonly sort_order: number;
}

/** In the order they are listed. */
export const NUTRIENTS: readonly Nutrient[] = NutrientCode.options.map((code, sort_order) => ({ code, unit: code === "energy_kcal" ? "kcal" : "g", sort_order }));

/** The most 100 g of a food can hold of a nutrient, in its unit: 100 g of a nutrient, and 900 kcal (pure fat). */
export function mostPer100g(code: NutrientCode): number {
  return code === "energy_kcal" ? 900 : 100;
}

/** A value per 100 g or ml, in the nutrient's unit, as whole thousandths, like an amount. */
export const Per100 = z.int().nonnegative().brand<"Per100">();
export type Per100 = z.infer<typeof Per100>;
export const per100 = makeUnit<Per100>(Per100);

/** The nutrients a person can aim for (I1). */
export const TARGET_NUTRIENTS = ["energy_kcal", "protein", "carbohydrate", "fat"] as const satisfies readonly NutrientCode[];
export const TargetNutrient = z.enum(TARGET_NUTRIENTS);
export type TargetNutrient = z.infer<typeof TargetNutrient>;

/** An amount per day, in the nutrient's unit, as whole thousandths. */
export const PerDay = z.int().positive().brand<"PerDay">();
export type PerDay = z.infer<typeof PerDay>;
export const perDay = makeUnit<PerDay>(PerDay);
