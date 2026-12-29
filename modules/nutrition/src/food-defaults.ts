// Reads the default values that apply to foods (B5b), and answers the food form's question about a food not saved yet.
import type { Nutrition } from "@gramstock/nutrition-contract/api";
import { GetFoodDefaultsInput } from "@gramstock/nutrition-contract/inputs";
import type { FoodDefaults } from "@gramstock/nutrition-contract/inputs";
import type { CatalogForNutrition } from "@gramstock/nutrition-contract/ports";
import type { FoodValueRecord } from "@gramstock/nutrition-contract/records";
import type { NutritionStorage } from "@gramstock/nutrition-contract/storage";
import type { Measure } from "@gramstock/shared/amounts/shared";
import type { FoodId } from "@gramstock/shared/ids";
import type { Ancestor } from "@gramstock/shared/inheritance";
import type { RequestContext } from "@gramstock/shared/request-context";
import { defaultsFor } from "./calc/defaults.ts";
import type { CategoryValues, DefaultsFood } from "./calc/defaults.ts";
import { valueOf } from "./food-values.ts";
import { requireTracking } from "./settings.ts";
import { parseInput, requirePermission } from "./support.ts";

export interface DefaultsDependencies {
  readonly storage: NutritionStorage;
  readonly catalog: CatalogForNutrition;
}

/** One request's reading: each category's values are read once. */
export function openDefaults({ storage, catalog }: DefaultsDependencies, context: RequestContext) {
  const read = new Set<FoodId>();
  const categories = new Map<FoodId, CategoryValues>();

  async function loadCategories(ids: readonly FoodId[]): Promise<void> {
    const fresh = [...new Set(ids)].filter((id) => !read.has(id));
    if (fresh.length === 0) {
      return;
    }
    const rows = await storage.transaction(async (tx) => {
      const found = new Map<FoodId, readonly FoodValueRecord[]>();
      for (const id of fresh) {
        const values = await tx.listValues(id);
        if (values.length > 0) {
          found.set(id, values);
        }
      }
      return found;
    });
    fresh.forEach((id) => read.add(id));
    // Most categories have no values, so the catalog is only asked about those that do.
    for (const { kind, food } of rows.size === 0 ? [] : await catalog.getFoods(context, { ids: [...rows.keys()] })) {
      if (kind === "category" && food.archived_at === null) {
        categories.set(food.id, { measure: food.measure, values: (rows.get(food.id) ?? []).map(valueOf) });
      }
    }
  }

  async function resolve(foods: readonly DefaultsFood[]): Promise<Map<FoodId, FoodDefaults>> {
    await loadCategories(foods.flatMap((food) => food.above.map((each) => each.category)));
    return new Map(foods.map((food) => [food.id, defaultsFor(food, categories)]));
  }

  return {
    resolve,
    /** For foods the catalog has. */
    async of(foods: readonly { readonly id: FoodId; readonly measure: Measure }[]): Promise<Map<FoodId, FoodDefaults>> {
      const asked: DefaultsFood[] = [];
      for (const { id, measure } of foods) {
        asked.push({ id, measure, above: await catalog.ancestors(context, { id }) });
      }
      return resolve(asked);
    },
  };
}

export function foodDefaultsOperations(deps: DefaultsDependencies): Pick<Nutrition, "getFoodDefaults"> {
  return {
    async getFoodDefaults(context, raw) {
      requirePermission(context, "nutrition:read");
      const { food_id, measure, above } = parseInput(GetFoodDefaultsInput, raw);
      await requireTracking(deps.storage, context);
      // One that is gone gives nothing.
      const known = new Set((above.length === 0 ? [] : await deps.catalog.getFoods(context, { ids: above.map((each) => each.category_id) })).map((view) => view.food.id));
      const all: Ancestor[] = [];
      for (const { category_id, distance } of above.filter((each) => known.has(each.category_id))) {
        all.push({ category: category_id, distance });
        for (const higher of await deps.catalog.ancestors(context, { id: category_id })) {
          all.push({ category: higher.category, distance: distance + higher.distance });
        }
      }
      // The food is above itself only in cards that saving would refuse as a loop (B2).
      const food = { id: food_id, measure, above: all.filter((each) => each.category !== food_id) };
      const found = (await openDefaults(deps, context).resolve([food])).get(food_id);
      return found ?? { values: [], from: [], conflicts: [], other_measure: [] };
    },
  };
}
