// Figures as they are kept, per 100: of a cooked batch (E4, D12) and of a meal of a saved day (F10). Turning figures into
// rows and rows back into figures, for both.
import type { CookNutrition } from "@gramstock/nutrition-contract/inputs";
import { mostPer100g, Per100 } from "@gramstock/nutrition-contract/nutrients";
import type { CookGroupRecord, CookRecord, CookValueRecord } from "@gramstock/nutrition-contract/records";
import type { KeptNutrientValue, NutrientValue } from "@gramstock/nutrition-contract/values";
import { toNumber } from "@gramstock/shared/amounts/shared";
import { NutrientCode } from "@gramstock/shared/nutrient-code";
import { eachNutrient, rounded, roundedAll, roundedNumber } from "./calc/figures.ts";
import type { Figures } from "./calc/recipe.ts";

/** What kept values rest on. */
export type Basis = Omit<CookRecord, "cook_id" | "created_at" | "updated_at">;
export type KeptValue = Omit<CookValueRecord, "cook_id" | "created_at" | "updated_at">;
export type KeptGroup = Omit<CookGroupRecord, "cook_id" | "created_at" | "updated_at">;

/** Kept figures; `group` is missing for a batch cooked before food groups were kept. */
export type SavedFigures = Omit<Figures, "group"> & Partial<Pick<Figures, "group">>;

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
  };
}

/** What a row says of a value; a nutrient that can't be calculated gets none, never a 0 (E6). */
function cells(value: KeptNutrientValue): Pick<KeptValue, "min" | "avg" | "max" | "partial" | "could_add"> | null {
  if (value.status === "unknown") {
    return null;
  }
  const { min, avg, max } = value.range;
  const partial = value.status === "at_least";
  const could_add = value.status === "known" ? thousandths(0) : value.could_add === undefined ? null : thousandths(value.could_add);
  return { min: thousandths(min), avg: thousandths(avg), max: thousandths(max), partial, could_add };
}

export function rowsOf(nutrition: CookNutrition): { basis: Basis; values: KeptValue[]; groups: KeptGroup[] } {
  const missing: Basis["missing"] = {};
  const values: KeptValue[] = [];
  for (const code of NutrientCode.options) {
    const value = nutrition.values[code];
    if (value.status !== "known") {
      missing[code] = value.missing;
    }
    const row = cells(value);
    if (row !== null) {
      values.push({ nutrient_code: code, ...row });
    }
  }
  const { weight_estimated, generic, spreads, assumed_density, to_taste, fruit_veg } = nutrition;
  const group_missing = fruit_veg === undefined || fruit_veg.status === "known" ? [] : fruit_veg.missing;
  const group = fruit_veg === undefined ? null : cells(fruit_veg);
  const groups: KeptGroup[] = group === null ? [] : [{ food_group_id: "fruit_veg", ...group }];
  return { basis: { weight_estimated, generic, spreads, assumed_density, excluded_to_taste: to_taste, missing, group_missing }, values, groups };
}

/**
 * A row read back. Where it was saved without `could_add`, the dish holds at most `most` per 100 g, and what the known
 * part leaves of that could be missing (E6).
 */
function read(row: KeptValue | KeptGroup, missing: Basis["group_missing"], most: number): NutrientValue {
  const range = { min: toNumber(row.min), avg: toNumber(row.avg), max: toNumber(row.max) };
  if (!row.partial) {
    return { status: "known", range };
  }
  return { status: "at_least", range, could_add: row.could_add === null ? Math.max(0, most - range.max) : toNumber(row.could_add), missing };
}

/** A nutrient named as missing with no row was saved before a value nothing is known of got one. */
function unsaved(missing: Basis["group_missing"], most: number): NutrientValue {
  return missing.length === 0 ? { status: "unknown", missing } : { status: "at_least", range: { min: 0, avg: 0, max: 0 }, could_add: most, missing };
}

function valueOf(basis: Basis, row: KeptValue | undefined, code: NutrientCode): NutrientValue {
  const missing = basis.missing[code] ?? [];
  return row === undefined ? unsaved(missing, mostPer100g(code)) : read(row, missing, mostPer100g(code));
}

/** Grams of a food group are bounded like those of a nutrient. */
function groupOf(basis: Basis, row: KeptGroup | undefined): NutrientValue | undefined {
  const most = mostPer100g("fibre");
  if (row === undefined) {
    return basis.group_missing.length === 0 ? undefined : unsaved(basis.group_missing, most);
  }
  return read(row, basis.group_missing, most);
}

export function figuresOfKept(basis: Basis, values: readonly KeptValue[], groups: readonly KeptGroup[]): SavedFigures {
  const rows = new Map(values.map((row) => [row.nutrient_code, row]));
  // Fruit and vegetables is the only group.
  const group = groupOf(basis, groups[0]);
  return {
    values: eachNutrient((code) => valueOf(basis, rows.get(code), code)),
    accuracy: { weight_estimated: basis.weight_estimated, generic: basis.generic, assumed_density: basis.assumed_density, to_taste: basis.excluded_to_taste },
    spreads: new Map(basis.spreads.map((spread) => [spread.food_id, spread.adds])),
    // Which food could add what isn't kept, only how much could be missing in all.
    gaps: new Map(),
    ...(group === undefined ? {} : { group }),
  };
}
