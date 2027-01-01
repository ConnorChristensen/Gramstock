// Reads a release of Foundation Foods or SR Legacy (USDA FoodData Central's JSON downloads) into the values Gramstock keeps: per 100 g, in kcal and
// grams, with each nutrient meaning what it means everywhere in Gramstock (L11). A nutrient USDA doesn't give is left out, never 0.
import { z } from "zod";
import type { NutrientCode } from "@gramstock/shared/nutrient-code";
import { KJ_PER_KCAL } from "@gramstock/shared/format-nutrient";

const Food = z.object({
  fdcId: z.int().positive(),
  description: z.string().trim().min(1),
  foodCategory: z.object({ description: z.string().min(1) }).optional(),
  foodNutrients: z.array(z.object({ nutrient: z.object({ id: z.int(), unitName: z.string() }), amount: z.number().optional() })),
});

/** Each of USDA's downloads holds one data set, its foods in the same shape under a key of its own. */
const Release = z.union([
  z.object({ FoundationFoods: z.array(Food) }).transform((release) => release.FoundationFoods),
  z.object({ SRLegacyFoods: z.array(Food) }).transform((release) => release.SRLegacyFoods),
]);

export type UsdaDataSet = "foundation" | "sr_legacy";

/** One data set's foods, and the date of the release they are from. */
export interface UsdaRelease {
  readonly data_set: UsdaDataSet;
  readonly release: string;
  readonly foods: readonly UsdaFood[];
}

export interface UsdaFood {
  readonly fdc_id: number;
  readonly name: string;
  readonly category: string | null;
  readonly values: Partial<Readonly<Record<NutrientCode, number>>>;
}

/** USDA's nutrient IDs, checked against the 2026-10-29 release of Foundation Foods and SR Legacy, each with the unit it must come in. */
const NUTRIENTS = {
  energy_specific: [2048, "kcal"],
  energy_general: [2047, "kcal"],
  energy: [1008, "kcal"],
  energy_kj: [1062, "kJ"],
  protein: [1003, "g"],
  fat: [1004, "g"],
  fat_nlea: [1085, "g"],
  carbohydrate_by_difference: [1005, "g"],
  fibre: [1079, "g"],
  fibre_aoac_2011: [2033, "g"],
  sugars: [2000, "g"],
  sugars_nlea: [1063, "g"],
  saturated_fat: [1258, "g"],
  sodium: [1093, "mg"],
} as const satisfies Record<string, readonly [number, string]>;

/** Sodium to salt (L11). */
const SALT_PER_SODIUM = 2.5;

const rounded = (value: number): number => Number(value.toFixed(3));

function valuesOf(food: z.infer<typeof Food>): UsdaFood["values"] {
  const amount = (key: keyof typeof NUTRIENTS): number | undefined => {
    const [id, unit] = NUTRIENTS[key];
    const found = food.foodNutrients.find((each) => each.nutrient.id === id && each.amount !== undefined);
    if (found !== undefined && found.nutrient.unitName !== unit) {
      throw new Error(`food ${String(food.fdcId)}: nutrient ${String(id)} is in ${found.nutrient.unitName}, not ${unit}`);
    }
    return found?.amount;
  };
  const kj = amount("energy_kj");
  const fibre = amount("fibre") ?? amount("fibre_aoac_2011");
  const byDifference = amount("carbohydrate_by_difference");
  const sodium = amount("sodium");
  // USDA's "by difference" includes fibre. Without a fibre figure the part without it is unknown, unless the whole is 0.
  const carbohydrate = byDifference === undefined ? undefined : fibre !== undefined ? byDifference - fibre : byDifference === 0 ? 0 : undefined;
  const values: Record<NutrientCode, number | undefined> = {
    energy_kcal: amount("energy_specific") ?? amount("energy_general") ?? amount("energy") ?? (kj === undefined ? undefined : kj / KJ_PER_KCAL),
    protein: amount("protein"),
    carbohydrate,
    fat: amount("fat") ?? amount("fat_nlea"),
    fibre,
    sugars: amount("sugars") ?? amount("sugars_nlea"),
    saturated_fat: amount("saturated_fat"),
    salt: sodium === undefined ? undefined : (sodium * SALT_PER_SODIUM) / 1000,
  };
  // "By difference" can come out below 0 (some raw meats). That is no amount of anything, so it is unknown, not rounded up to 0.
  return Object.fromEntries(Object.entries(values).flatMap(([code, value]) => (value === undefined || value < 0 ? [] : [[code, rounded(value)]])));
}

/** The foods of a release that have at least one value. A release in another shape is refused as a whole. */
export function readRelease(json: unknown): UsdaFood[] {
  return Release.parse(json).flatMap((food) => {
    const values = valuesOf(food);
    return Object.keys(values).length === 0 ? [] : [{ fdc_id: food.fdcId, name: food.description, category: food.foodCategory?.description ?? null, values }];
  });
}
