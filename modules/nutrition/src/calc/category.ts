// A category's figures (B5, B5a), each nutrient on its own: the lowest, highest and mean over the products in stock that
// have it; over every product inside when none in stock does; else unknown, naming the category. A product measured the
// other way counts through its density: the one set, or the default's range (B8a).
import type { LeftOut, RangeSource } from "@gramstock/nutrition-contract/inputs";
import type { NutrientValue, NutrientValues, ValueRange } from "@gramstock/nutrition-contract/values";
import type { FoodId } from "@gramstock/shared/ids";
import { NutrientCode } from "@gramstock/shared/nutrient-code";
import { eachNutrient } from "./figures.ts";

/** A product inside the category, at any depth, not archived. */
export interface CategoryProduct {
  readonly id: FoodId;
  readonly in_stock: boolean;
  /** Its known values per 100 of its own measure: a dish's can be a range (E4). */
  readonly values: Partial<Readonly<Record<NutrientCode, ValueRange>>>;
  /** Turns a value per 100 of its measure into one per 100 of the category's: 1 for the same measure, a range for the default density. */
  readonly rate: ValueRange;
  readonly assumed: boolean;
}

/**
 * The grams per 100 of a food group over the same products as the ranges (I3): those in stock that have a known share,
 * else all that do. A share by weight needs no density. Null when no product inside has one.
 */
export function categoryShare(products: readonly { readonly in_stock: boolean; readonly group: NutrientValue; readonly guessed: readonly FoodId[] }[]): { group: NutrientValue; guessed: FoodId[] } | null {
  for (const among of [products.filter((product) => product.in_stock), products]) {
    const found = among.flatMap((product) => (product.group.status === "known" ? [{ range: product.group.range, guessed: product.guessed }] : []));
    if (found.length > 0) {
      const min = Math.min(...found.map((each) => each.range.min));
      const max = Math.max(...found.map((each) => each.range.max));
      const avg = Math.min(max, Math.max(min, found.reduce((total, each) => total + each.range.avg, 0) / found.length));
      return { group: { status: "known", range: { min, avg, max } }, guessed: [...new Set(found.flatMap((each) => each.guessed))] };
    }
  }
  return null;
}

export interface CategoryFigures {
  readonly values: NutrientValues;
  readonly sources: Readonly<Record<NutrientCode, RangeSource>>;
  readonly used: readonly { readonly food_id: FoodId; readonly in_stock: boolean; readonly energy: NutrientValue }[];
  readonly left_out: readonly LeftOut[];
  /** The products behind a range that counted on the default density (B8a). */
  readonly assumed_density: readonly FoodId[];
}

/** `values[code]` of a product in the category's measure, or null when it has none that can be counted. */
function counted(product: CategoryProduct, code: NutrientCode): ValueRange | null {
  const value = product.values[code];
  const { rate } = product;
  return value === undefined ? null : { min: value.min * rate.min, avg: value.avg * rate.avg, max: value.max * rate.max };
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
        const min = Math.min(...values.map((value) => value.min));
        const max = Math.max(...values.map((value) => value.max));
        // Kept inside the ends, which rounding in the division could step past.
        const avg = Math.min(max, Math.max(min, values.reduce((total, value) => total + value.avg, 0) / values.length));
        return { value: { status: "known", range: { min, avg, max } }, source };
      }
    }
    return { value: { status: "unknown", missing: [category] }, source: "none" };
  }

  const figures = eachNutrient(figure);

  const left_out = (stocked.length > 0 ? stocked : products).flatMap((product): LeftOut[] => {
    const codes = NutrientCode.options.filter((code) => product.values[code] === undefined);
    return codes.length === 0 ? [] : [{ reason: "no_value", food_id: product.id, codes }];
  });

  return {
    values: eachNutrient((code) => figures[code].value),
    sources: eachNutrient((code) => figures[code].source),
    used: products
      .filter((product) => used.has(product.id))
      .map((product) => {
        const energy = counted(product, "energy_kcal");
        return {
          food_id: product.id,
          in_stock: product.in_stock,
          energy: energy === null ? { status: "unknown", missing: [product.id] } : { status: "known", range: energy },
        };
      }),
    left_out,
    assumed_density: products.filter((product) => product.assumed && used.has(product.id)).map((product) => product.id),
  };
}
