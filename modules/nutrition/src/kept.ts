// Figures as they are kept, per 100: of a cooked batch (E4, D12) and of a meal of a saved day (F10). Turning figures into
// rows and rows back into figures, for both.
import type { CookNutrition } from "@gramstock/nutrition-contract/inputs";
import { Per100 } from "@gramstock/nutrition-contract/nutrients";
import type { CookGroupRecord, CookRecord, CookValueRecord } from "@gramstock/nutrition-contract/records";
import type { NutrientValue } from "@gramstock/nutrition-contract/values";
import { toNumber } from "@gramstock/shared/amounts/shared";
import { NutrientCode } from "@gramstock/shared/nutrient-code";
import { eachNutrient, rounded, roundedAll, roundedNumber } from "./calc/figures.ts";
import type { Figures } from "./calc/recipe.ts";

/** What kept values rest on. */
export type Basis = Omit<CookRecord, "cook_id" | "created_at" | "updated_at">;
export type KeptValue = Omit<CookValueRecord, "cook_id" | "created_at" | "updated_at">;
export type KeptGroup = Omit<CookGroupRecord, "cook_id" | "created_at" | "updated_at">;

/** Kept figures; `group` is missing for a batch cooked before food groups were kept. */
export type SavedFigures = Omit<Figures, "group" | "guessed"> & Partial<Pick<Figures, "group" | "guessed">>;

/** Per 100 is stored in whole thousandths. */
const thousandths = (value: number): Per100 => Per100.parse(Math.round(value * 1000));

/** Figures rounded as they are kept. */
export function keptOf(figures: Figures): CookNutrition {
  const { weight_estimated, generic, assumed_density, to_taste } = figures.accuracy;
  return {
    values: roundedAll(figures.values),
    weight_estimated,
    generic,
    spreads: [...figures.spreads].map(([food_id, spread]) => ({ food_id, adds: eachNutrient((code) => roundedNumber(spread[code])) })),
    assumed_density,
    to_taste,
    fruit_veg: rounded(figures.group),
    guessed: [...figures.guessed],
  };
}

/** A nutrient that is unknown gets no row, never a 0 (E6). */
export function rowsOf(nutrition: CookNutrition): { basis: Basis; values: KeptValue[]; groups: KeptGroup[] } {
  const missing: Basis["missing"] = {};
  const values: KeptValue[] = [];
  for (const code of NutrientCode.options) {
    const value = nutrition.values[code];
    if (value.status !== "known") {
      missing[code] = value.missing;
    }
    if (value.status !== "unknown") {
      const { min, avg, max } = value.range;
      values.push({ nutrient_code: code, min: thousandths(min), avg: thousandths(avg), max: thousandths(max), partial: value.status === "at_least" });
    }
  }
  const { weight_estimated, generic, spreads, assumed_density, to_taste, fruit_veg, guessed } = nutrition;
  const group_missing = fruit_veg === undefined || fruit_veg.status === "known" ? [] : fruit_veg.missing;
  const groups: KeptGroup[] = [];
  if (fruit_veg !== undefined && fruit_veg.status !== "unknown") {
    const { min, avg, max } = fruit_veg.range;
    groups.push({ food_group_id: "fruit_veg", min: thousandths(min), avg: thousandths(avg), max: thousandths(max), partial: fruit_veg.status === "at_least" });
  }
  return { basis: { weight_estimated, generic, spreads, assumed_density, excluded_to_taste: to_taste, missing, group_missing, guessed }, values, groups };
}

function valueOf(basis: Basis, row: KeptValue | undefined, code: NutrientCode): NutrientValue {
  const missing = basis.missing[code] ?? [];
  if (row === undefined) {
    return { status: "unknown", missing };
  }
  const range = { min: toNumber(row.min), avg: toNumber(row.avg), max: toNumber(row.max) };
  return row.partial ? { status: "at_least", range, missing } : { status: "known", range };
}

function groupOf(basis: Basis, row: KeptGroup | undefined): NutrientValue | undefined {
  if (row === undefined) {
    return basis.group_missing.length === 0 ? undefined : { status: "unknown", missing: basis.group_missing };
  }
  const range = { min: toNumber(row.min), avg: toNumber(row.avg), max: toNumber(row.max) };
  return row.partial ? { status: "at_least", range, missing: basis.group_missing } : { status: "known", range };
}

export function figuresOfKept(basis: Basis, values: readonly KeptValue[], groups: readonly KeptGroup[]): SavedFigures {
  const rows = new Map(values.map((row) => [row.nutrient_code, row]));
  // Fruit and vegetables is the only group.
  const group = groupOf(basis, groups[0]);
  return {
    values: eachNutrient((code) => valueOf(basis, rows.get(code), code)),
    accuracy: { weight_estimated: basis.weight_estimated, generic: basis.generic, assumed_density: basis.assumed_density, to_taste: basis.excluded_to_taste },
    spreads: new Map(basis.spreads.map((spread) => [spread.food_id, spread.adds])),
    ...(group === undefined ? {} : { group, guessed: basis.guessed }),
  };
}
