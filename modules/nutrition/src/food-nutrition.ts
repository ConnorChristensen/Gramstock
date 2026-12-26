// The figures of any food per 100 g or ml (B5, B5a): a product's own, or the range over what a category holds. Worked
// out on each read, never stored (ERD rule 6.9).
import type { Nutrition } from "@gramstock/nutrition-contract/api";
import { GetFoodNutritionInput } from "@gramstock/nutrition-contract/inputs";
import type { FoodNutrition } from "@gramstock/nutrition-contract/inputs";
import type { Accuracy, NutrientValue, NutrientValues } from "@gramstock/nutrition-contract/values";
import type { FoodId } from "@gramstock/shared/ids";
import type { NutrientCode } from "@gramstock/shared/nutrient-code";
import { categoryFigures } from "./calc/category.ts";
import { requireTracking } from "./settings.ts";
import { fail, parseInput, requirePermission } from "./support.ts";
import { ownValues, productsInside } from "./tree.ts";
import type { TreeDependencies } from "./tree.ts";

const EXACT: Accuracy = { weight_estimated: false, generic: [], assumed_density: [], to_taste: [] };

function ownFigures(food: FoodId, values: Partial<Readonly<Record<NutrientCode, number>>>): NutrientValues {
  const figure = (code: NutrientCode): NutrientValue => {
    const value = values[code];
    return value === undefined ? { status: "unknown", missing: [food] } : { status: "known", range: { min: value, avg: value, max: value } };
  };
  return {
    energy_kcal: figure("energy_kcal"),
    protein: figure("protein"),
    carbohydrate: figure("carbohydrate"),
    fat: figure("fat"),
    fibre: figure("fibre"),
    sugars: figure("sugars"),
    saturated_fat: figure("saturated_fat"),
    salt: figure("salt"),
  };
}

/** Figures are calculated unrounded, and answered to 0.001. */
function rounded(value: NutrientValue): NutrientValue {
  if (value.status === "unknown") {
    return value;
  }
  const round = (number: number) => Math.round(number * 1000) / 1000;
  return { ...value, range: { min: round(value.range.min), avg: round(value.range.avg), max: round(value.range.max) } };
}

const roundedAll = (values: NutrientValues): NutrientValues => ({
  energy_kcal: rounded(values.energy_kcal),
  protein: rounded(values.protein),
  carbohydrate: rounded(values.carbohydrate),
  fat: rounded(values.fat),
  fibre: rounded(values.fibre),
  sugars: rounded(values.sugars),
  saturated_fat: rounded(values.saturated_fat),
  salt: rounded(values.salt),
});

export function foodNutritionOperations(deps: TreeDependencies): Pick<Nutrition, "getFoodNutrition"> {
  const { storage, catalog, stock } = deps;
  return {
    async getFoodNutrition(context, raw): Promise<FoodNutrition> {
      requirePermission(context, "nutrition:read");
      const { food_id } = parseInput(GetFoodNutritionInput, raw);
      await requireTracking(storage, context);
      const [view] = await catalog.getFoods(context, { ids: [food_id] });
      if (view === undefined) {
        return fail({ code: "food_not_found", food_id });
      }
      const per = view.food.measure;
      if (view.kind === "category") {
        const products = await productsInside(deps, context, { id: food_id, measure: per });
        const figures = categoryFigures(food_id, products);
        return {
          food_id,
          per,
          values: roundedAll(figures.values),
          basis: {
            kind: "category",
            sources: figures.sources,
            listed: products.length,
            in_stock: stock === null ? null : products.filter((product) => product.in_stock).length,
            used: figures.used.map((product) => ({ ...product, energy: rounded(product.energy) })),
            left_out: [...figures.left_out],
          },
          accuracy: { ...EXACT, generic: [food_id] },
        };
      }
      const values = await storage.transaction((tx) => ownValues(tx, food_id));
      return { food_id, per, values: ownFigures(food_id, values), basis: { kind: view.product.prepared ? "recipe" : "product" }, accuracy: EXACT };
    },
  };
}
