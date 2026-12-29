// The nutrition boxes of the food form as pure functions: what they show, and what is read from them. An empty box is
// unknown, never 0 (E6). Values are kept in kcal and grams; a person who reads kJ types and sees kJ (L5).
import { mostPer100g } from "@gramstock/nutrition-contract/nutrients";
import type { FoodValueSource, EnergyUnit } from "@gramstock/nutrition-contract/records";
import type { Measure } from "@gramstock/shared/amounts/shared";
import { KJ_PER_KCAL } from "@gramstock/shared/format-nutrient";
import type { NutrientCode } from "@gramstock/shared/nutrient-code";
import { numberText } from "./food-form-model.ts";

/** In the order of the boxes: two columns, read across. */
export const NUTRIENT_BOXES: readonly NutrientCode[] = ["energy_kcal", "sugars", "fat", "fibre", "saturated_fat", "protein", "carbohydrate", "salt"];

/** A value of a food as the API carries it, per 100 g or ml. */
export interface NutrientValue {
  readonly code: NutrientCode;
  readonly per_100: number;
  /** What `per_100` is per 100 of, null or absent for the food's own measure. */
  readonly per_measure?: Measure | null;
  readonly source: FoodValueSource;
}

/** What a value per 100 of `per_measure` is per 100 of the food's `measure`, at `density` g per ml (B8a). */
export function inMeasure(value: NutrientValue, measure: Measure, density: number): NutrientValue {
  const per = value.per_measure ?? measure;
  if (per === measure) {
    return value;
  }
  // 1 ml is `density` g.
  return { ...value, per_100: rounded(value.per_100 * (measure === "ml" ? density : 1 / density), 3), per_measure: null };
}

/** The boxes someone typed in; the others show what was saved. */
export type TypedNutrients = Partial<Readonly<Record<NutrientCode, string>>>;

export type NutrientErrorCode = "nutrient_invalid" | "nutrient_too_large";

export interface NutrientError {
  readonly code: NutrientErrorCode;
  /** The most that fits, in the box's unit. */
  readonly max: number;
}

const isEnergyInKj = (code: NutrientCode, unit: EnergyUnit): boolean => code === "energy_kcal" && unit === "kJ";

const rounded = (value: number, decimals: number): number => Number(value.toFixed(decimals));

/** What a box shows for a saved value. */
export function nutrientText(value: NutrientValue | undefined, code: NutrientCode, unit: EnergyUnit, locale: string): string {
  if (value === undefined) {
    return "";
  }
  return numberText(isEnergyInKj(code, unit) ? rounded(value.per_100 * KJ_PER_KCAL, 1) : value.per_100, locale);
}

/**
 * What the boxes say, in the order of the boxes. A box left as it was keeps its saved value and where it came from, or
 * else what a lookup `suggested`. A value from anywhere but the pack is `manual` once it is typed over.
 */
export function readNutrients(
  typed: TypedNutrients,
  saved: readonly NutrientValue[],
  options: { readonly unit: EnergyUnit; readonly measure: Measure; readonly locale: string; readonly density?: number; /** Where a value typed in an empty box is from: the label, or `manual` on a category, which has none. */ readonly typedSource?: FoodValueSource },
  suggested: readonly NutrientValue[] = [],
): { readonly values: readonly NutrientValue[]; readonly errors: Partial<Readonly<Record<NutrientCode, NutrientError>>> } {
  const values: NutrientValue[] = [];
  const errors: Partial<Record<NutrientCode, NutrientError>> = {};
  for (const code of NUTRIENT_BOXES) {
    const kept = saved.find((value) => value.code === code);
    const before = kept ?? suggested.find((value) => value.code === code);
    const text = typed[code]?.trim();
    // 100 ml can weigh more than 100 g, so only a food measured in grams has a most.
    const factor = isEnergyInKj(code, options.unit) ? KJ_PER_KCAL : 1;
    const max = rounded(mostPer100g(code) * factor, 1);
    if (text === undefined || text === nutrientText(before === undefined ? undefined : inMeasure(before, options.measure, options.density ?? 1), code, options.unit, options.locale)) {
      if (before === undefined) {
        continue;
      }
      // Volunteers type the source's figures in, so a suggested one is checked like a typed one.
      if (kept === undefined && (before.per_measure ?? options.measure) === "g" && before.per_100 > mostPer100g(code)) {
        errors[code] = { code: "nutrient_too_large", max };
        continue;
      }
      values.push(before);
      continue;
    }
    if (text === "") {
      continue;
    }
    if (!/^\d{1,7}([.,]\d{1,3})?$/u.test(text)) {
      errors[code] = { code: "nutrient_invalid", max };
      continue;
    }
    const per_100 = rounded(Number(text.replace(",", ".")) / factor, 3);
    if (options.measure === "g" && per_100 > mostPer100g(code)) {
      errors[code] = { code: "nutrient_too_large", max };
      continue;
    }
    values.push({ code, per_100, source: before === undefined || before.source === "label" ? (options.typedSource ?? "label") : "manual" });
  }
  return { values, errors };
}

/** Whether a save has anything to write. */
export function sameNutrients(a: readonly NutrientValue[], b: readonly NutrientValue[]): boolean {
  const text = (values: readonly NutrientValue[]) => JSON.stringify(values.map((value) => `${value.code} ${String(value.per_100)} ${value.per_measure ?? ""} ${value.source}`).sort((x, y) => x.localeCompare(y)));
  return text(a) === text(b);
}
