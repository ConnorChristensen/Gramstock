// The limits and minima a person can keep besides their targets (I1), and the food groups of the built-in guideline
// (I3). What each limit is about, which way it binds and its unit are fixed; only the amount is a person's.
import { z } from "zod";
import type { NutrientCode } from "@gramstock/shared/nutrient-code";

export const FoodGroupCode = z.enum(["fruit_veg"]);
export type FoodGroupCode = z.infer<typeof FoodGroupCode>;

/** `percent_energy`: the share of a day's or week's energy, at 9 kcal per gram of fat. */
export const LimitUnit = z.enum(["absolute", "percent_energy"]);
export type LimitUnit = z.infer<typeof LimitUnit>;

export const LimitKind = z.enum(["min", "max"]);
export type LimitKind = z.infer<typeof LimitKind>;

/** In the order they are shown. */
export const LimitCode = z.enum(["salt", "saturated_fat", "fat", "fibre", "fruit_veg", "sugars"]);
export type LimitCode = z.infer<typeof LimitCode>;

export type LimitSubject = { readonly nutrient: NutrientCode } | { readonly food_group: FoodGroupCode };

export const LIMITS: Readonly<Record<LimitCode, { readonly subject: LimitSubject; readonly kind: LimitKind; readonly unit: LimitUnit }>> = {
  salt: { subject: { nutrient: "salt" }, kind: "max", unit: "absolute" },
  saturated_fat: { subject: { nutrient: "saturated_fat" }, kind: "max", unit: "percent_energy" },
  fat: { subject: { nutrient: "fat" }, kind: "max", unit: "percent_energy" },
  fibre: { subject: { nutrient: "fibre" }, kind: "min", unit: "absolute" },
  fruit_veg: { subject: { food_group: "fruit_veg" }, kind: "min", unit: "absolute" },
  sugars: { subject: { nutrient: "sugars" }, kind: "max", unit: "absolute" },
};
