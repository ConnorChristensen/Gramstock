// Density, in g per ml (B8): the one thing that turns an amount of grams into millilitres or back. Held as
// whole thousandths like an amount (ERD section 9): 0.9 g/ml is 900.
import { z } from "zod";
import type { Measure } from "./shared.ts";

/** The largest density accepted, in g per ml: well above any food, to catch a weight typed into the box. */
export const MAX_DENSITY = 100;

export const Density = z.int().min(1).max(MAX_DENSITY * 1000).brand<"Density">();
export type Density = z.infer<typeof Density>;

/** B8a: what applies to a food that nothing gives a density: 1 g/ml. Never stored on the food. */
export const DEFAULT_DENSITY = Density.parse(1000);

/** B8a: how far the default may be off, as a share of it: a food counting on it is between 0.85 and 1.15 g/ml. */
export const DEFAULT_DENSITY_MARGIN = 0.15;

/** How many units of `to` one unit of `from` is. */
export function rateOf(from: Measure, to: Measure, density: Density): number {
  if (from === to) {
    return 1;
  }
  return from === "ml" ? density / 1000 : 1000 / density;
}

/** Whole thousandths of one measure as whole thousandths of the other, rounded to the nearest. */
export function convert(thousandths: number, from: Measure, to: Measure, density: Density): number {
  return Math.round(thousandths * rateOf(from, to, density));
}
