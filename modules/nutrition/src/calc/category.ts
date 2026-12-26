// A category's figures (B5, B5a), each nutrient on its own: the lowest, highest and mean over the products in stock that
// have it; over every product inside when none in stock does; else unknown, naming the category. A product measured the
// other way counts through its density, and is left out without one.
import type { LeftOut, RangeSource } from "@gramstock/nutrition-contract/inputs";
import type { NutrientValue, NutrientValues } from "@gramstock/nutrition-contract/values";
import type { FoodId } from "@gramstock/shared/ids";
import { NutrientCode } from "@gramstock/shared/nutrient-code";

/** A product inside the category, at any depth, not archived. */
export interface CategoryProduct {
  readonly id: FoodId;
  readonly in_stock: boolean;
  /** Its known values per 100 of its own measure. */
  readonly values: Partial<Readonly<Record<NutrientCode, number>>>;
  /** Turns a value per 100 of its measure into one per 100 of the category's: 1 for the same measure, null without a density. */
  readonly rate: number | null;
}

export interface CategoryFigures {
  readonly values: NutrientValues;
  readonly sources: Readonly<Record<NutrientCode, RangeSource>>;
  readonly used: readonly { readonly food_id: FoodId; readonly in_stock: boolean; readonly energy: NutrientValue }[];
  readonly left_out: readonly LeftOut[];
}

/** `values[code]` of a product in the category's measure, or null when it has none that can be counted. */
function counted(product: CategoryProduct, code: NutrientCode): number | null {
  const value = product.values[code];
  return value === undefined || product.rate === null ? null : value * product.rate;
}

export function categoryFigures(category: FoodId, products: readonly CategoryProduct[]): CategoryFigures {
  const stocked = products.filter((product) => product.in_stock);
  const used = new Set<FoodId>();

  function figure(code: NutrientCode): { value: NutrientValue; source: RangeSource } {
    for (const [source, among] of [["in_stock", stocked], ["all", products]] as const) {
      const found = among.flatMap((product) => {
        const value = counted(product, code);
        return value === null ? [] : [{ id: product.id, value }];
      });
      if (found.length > 0) {
        found.forEach(({ id }) => used.add(id));
        const values = found.map((each) => each.value);
        const min = Math.min(...values);
        const max = Math.max(...values);
        // Kept inside the ends, which rounding in the division could step past.
        const avg = Math.min(max, Math.max(min, values.reduce((total, value) => total + value, 0) / values.length));
        return { value: { status: "known", range: { min, avg, max } }, source };
      }
    }
    return { value: { status: "unknown", missing: [category] }, source: "none" };
  }

  const figures = {
    energy_kcal: figure("energy_kcal"),
    protein: figure("protein"),
    carbohydrate: figure("carbohydrate"),
    fat: figure("fat"),
    fibre: figure("fibre"),
    sugars: figure("sugars"),
    saturated_fat: figure("saturated_fat"),
    salt: figure("salt"),
  };
  const byCode = <Result>(pick: (each: (typeof figures)[NutrientCode]) => Result): Record<NutrientCode, Result> => ({
    energy_kcal: pick(figures.energy_kcal),
    protein: pick(figures.protein),
    carbohydrate: pick(figures.carbohydrate),
    fat: pick(figures.fat),
    fibre: pick(figures.fibre),
    sugars: pick(figures.sugars),
    saturated_fat: pick(figures.saturated_fat),
    salt: pick(figures.salt),
  });

  const left_out = (stocked.length > 0 ? stocked : products).flatMap((product): LeftOut[] => {
    const codes = NutrientCode.options.filter((code) => product.values[code] === undefined);
    if (product.rate === null && codes.length < NutrientCode.options.length) {
      return [{ reason: "no_density", food_id: product.id }];
    }
    return codes.length === 0 ? [] : [{ reason: "no_value", food_id: product.id, codes }];
  });

  return {
    values: byCode((each) => each.value),
    sources: byCode((each) => each.source),
    used: products
      .filter((product) => used.has(product.id))
      .map((product) => {
        const energy = counted(product, "energy_kcal");
        return {
          food_id: product.id,
          in_stock: product.in_stock,
          energy: energy === null ? { status: "unknown", missing: [product.id] } : { status: "known", range: { min: energy, avg: energy, max: energy } },
        };
      }),
    left_out,
  };
}
