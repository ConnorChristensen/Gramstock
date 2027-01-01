// A category's figures (B5, B5a), each nutrient on its own: the lowest, highest and mean over the products in stock that
// have it; over every product inside when none in stock does; else the category's own default (B5b); else only bounded
// (E6), naming the category.
import type { LeftOut, RangeSource } from "@gramstock/nutrition-contract/inputs";
import type { NutrientValue, NutrientValues, ValueRange } from "@gramstock/nutrition-contract/values";
import type { FoodId } from "@gramstock/shared/ids";
import { NutrientCode } from "@gramstock/shared/nutrient-code";
import { boundsOf } from "./bounds.ts";
import { eachNutrient } from "./figures.ts";
import { noValue } from "./recipe.ts";

/** A product inside the category, at any depth, not archived. */
export interface CategoryProduct {
  readonly id: FoodId;
  readonly in_stock: boolean;
  /** Its known values per 100 of the category's measure: a range for a dish (E4) or a default density (B8a). */
  readonly values: Partial<Readonly<Record<NutrientCode, ValueRange>>>;
  /** Some value was converted by the default density (B8a). */
  readonly assumed: boolean;
}

/**
 * The grams per 100 of a food group over the same products as the ranges (I3): those in stock that have a known share,
 * else all that do. A share by weight needs no density. Null when no product inside has one.
 */
export function categoryShare(products: readonly { readonly in_stock: boolean; readonly group: NutrientValue }[]): NutrientValue | null {
  for (const among of [products.filter((product) => product.in_stock), products]) {
    const found = among.flatMap((product) => (product.group.status === "known" ? [product.group.range] : []));
    if (found.length > 0) {
      const min = Math.min(...found.map((range) => range.min));
      const max = Math.max(...found.map((range) => range.max));
      const avg = Math.min(max, Math.max(min, found.reduce((total, range) => total + range.avg, 0) / found.length));
      return { status: "known", range: { min, avg, max } };
    }
  }
  return null;
}

/** What stands in for a nutrient no product inside has: the category's defaults, its own or from above it (B5b). */
export type CategoryDefaults = Pick<CategoryProduct, "values" | "assumed">;

const NO_DEFAULTS: CategoryDefaults = { values: {}, assumed: false };

export interface CategoryFigures {
  readonly values: NutrientValues;
  readonly sources: Readonly<Record<NutrientCode, RangeSource>>;
  readonly used: readonly { readonly food_id: FoodId; readonly in_stock: boolean; readonly energy: NutrientValue }[];
  readonly left_out: readonly LeftOut[];
  /** The foods behind a range that counted on the default density (B8a). */
  readonly assumed_density: readonly FoodId[];
}

/** `weight` is what 100 of the category's measure weighs at most, which bounds a nutrient nothing gives it (E6). */
export function categoryFigures(category: FoodId, products: readonly CategoryProduct[], defaults: CategoryDefaults = NO_DEFAULTS, weight = 100): CategoryFigures {
  const stocked = products.filter((product) => product.in_stock);
  const used = new Set<FoodId>();

  /** Null where neither a product nor the defaults give a value. */
  function figure(code: NutrientCode): { range: ValueRange | null; source: RangeSource } {
    for (const [source, among] of [["in_stock", stocked], ["all", products]] as const) {
      const found = among.flatMap((product) => {
        const value = product.values[code];
        return value === undefined ? [] : [{ id: product.id, value }];
      });
      if (found.length > 0) {
        found.forEach(({ id }) => used.add(id));
        const values = found.map((each) => each.value);
        const min = Math.min(...values.map((value) => value.min));
        const max = Math.max(...values.map((value) => value.max));
        // Kept inside the ends, which rounding in the division could step past.
        const avg = Math.min(max, Math.max(min, values.reduce((total, value) => total + value.avg, 0) / values.length));
        return { range: { min, avg, max }, source };
      }
    }
    const own = defaults.values[code];
    return own === undefined ? { range: null, source: "none" } : { range: own, source: "default" };
  }

  const figures = eachNutrient(figure);
  const ranges: Partial<Record<NutrientCode, ValueRange>> = {};
  for (const code of NutrientCode.options) {
    const { range } = figures[code];
    if (range !== null) {
      ranges[code] = range;
    }
  }
  const bounds = boundsOf(weight, ranges);

  const stoodIn = defaults.assumed && NutrientCode.options.some((code) => figures[code].source === "default");

  const left_out = (stocked.length > 0 ? stocked : products).flatMap((product): LeftOut[] => {
    const codes = NutrientCode.options.filter((code) => product.values[code] === undefined);
    return codes.length === 0 ? [] : [{ reason: "no_value", food_id: product.id, codes }];
  });

  return {
    values: eachNutrient((code): NutrientValue => {
      const { range } = figures[code];
      return range === null ? noValue(category, bounds[code]) : { status: "known", range };
    }),
    sources: eachNutrient((code) => figures[code].source),
    used: products
      .filter((product) => used.has(product.id))
      .map((product) => {
        const energy = product.values.energy_kcal;
        return {
          food_id: product.id,
          in_stock: product.in_stock,
          energy: energy === undefined ? noValue(product.id, boundsOf(weight).energy_kcal) : { status: "known", range: energy },
        };
      }),
    left_out,
    assumed_density: [...products.filter((product) => product.assumed && used.has(product.id)).map((product) => product.id), ...(stoodIn ? [category] : [])],
  };
}
