// Reads what a calculation needs through the ports. The calculations in `calc/` get plain data.
import { toNumber } from "@gramstock/shared/amounts/shared";
import type { Measure } from "@gramstock/shared/amounts/shared";
import { rateOf } from "@gramstock/shared/amounts/density";
import type { CatalogForNutrition, StockForNutrition } from "@gramstock/nutrition-contract/ports";
import type { NutritionStorage, NutritionTransaction } from "@gramstock/nutrition-contract/storage";
import type { FoodId } from "@gramstock/shared/ids";
import type { NutrientCode } from "@gramstock/shared/nutrient-code";
import type { RequestContext } from "@gramstock/shared/request-context";
import type { CategoryProduct } from "./calc/category.ts";

export interface TreeDependencies {
  readonly storage: NutritionStorage;
  readonly catalog: CatalogForNutrition;
  readonly stock: StockForNutrition | null;
}

/** A food's own known values, as plain numbers. */
export async function ownValues(tx: NutritionTransaction, food: FoodId): Promise<Partial<Record<NutrientCode, number>>> {
  const values: Partial<Record<NutrientCode, number>> = {};
  for (const row of await tx.listValues(food)) {
    values[row.nutrient_code] = toNumber(row.per_100);
  }
  return values;
}

/** The products inside a category at any depth, not archived, ready for its range. */
export async function productsInside(deps: TreeDependencies, context: RequestContext, category: { readonly id: FoodId; readonly measure: Measure }): Promise<CategoryProduct[]> {
  const { storage, catalog, stock } = deps;
  const inside = (await catalog.descendants(context, { id: category.id })).filter((view) => view.kind === "product" && view.food.archived_at === null);
  const ids = inside.map((view) => view.food.id);
  const stocked = new Set(stock === null || ids.length === 0 ? [] : await stock.inStockProducts(context, { among: ids }));
  const mixed = inside.filter((view) => view.food.measure !== category.measure).map((view) => view.food.id);
  const densities = new Map((mixed.length === 0 ? [] : await catalog.densities(context, { ids: mixed })).map((view) => [view.food_id, view]));
  const rate = (id: FoodId, measure: Measure): number | null => {
    if (measure === category.measure) {
      return 1;
    }
    const density = densities.get(id);
    // Never the assumed density (B8a): a range doesn't mix units on an assumption.
    return density?.kind === "own" || density?.kind === "inherited" ? rateOf(category.measure, measure, density.density) : null;
  };
  // A dish has no rows of its own: its values come from its recipe.
  return storage.transaction(async (tx) => {
    const products: CategoryProduct[] = [];
    for (const { food } of inside) {
      products.push({ id: food.id, in_stock: stocked.has(food.id), values: await ownValues(tx, food.id), rate: rate(food.id, food.measure) });
    }
    return products;
  });
}
