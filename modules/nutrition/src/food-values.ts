// A food's own values per 100 g or ml (B3): read, and saved as a whole. An unknown nutrient has no row, never a 0 (E6).
import type { Nutrition } from "@gramstock/nutrition-contract/api";
import { GetFoodValuesInput, SetFoodValuesInput } from "@gramstock/nutrition-contract/inputs";
import type { FoodValue, FoodValues } from "@gramstock/nutrition-contract/inputs";
import { mostPer100g, NUTRIENTS, per100 } from "@gramstock/nutrition-contract/nutrients";
import type { Per100 } from "@gramstock/nutrition-contract/nutrients";
import type { CatalogForNutrition } from "@gramstock/nutrition-contract/ports";
import type { FoodValueRecord } from "@gramstock/nutrition-contract/records";
import type { NutritionStorage, NutritionTransaction } from "@gramstock/nutrition-contract/storage";
import { AmountError } from "@gramstock/shared/amounts/shared";
import type { Timestamp } from "@gramstock/shared/dates";
import type { FoodId } from "@gramstock/shared/ids";
import type { RequestContext } from "@gramstock/shared/request-context";
import { publish } from "./events.ts";
import { requireTracking } from "./settings.ts";
import { fail, nextVersion, parseInput, requirePermission } from "./support.ts";

export interface FoodValuesDependencies {
  readonly storage: NutritionStorage;
  readonly catalog: CatalogForNutrition;
  readonly now: () => Timestamp;
}

const order = new Map(NUTRIENTS.map((nutrient) => [nutrient.code, nutrient.sort_order]));

function inOrder(values: readonly FoodValue[]): FoodValue[] {
  return [...values].sort((a, b) => (order.get(a.code) ?? 0) - (order.get(b.code) ?? 0));
}

const valueOf = (row: FoodValueRecord): FoodValue => ({ code: row.nutrient_code, per_100: row.per_100, per_measure: row.per_measure, source: row.source });

export function foodValuesOperations(deps: FoodValuesDependencies): Pick<Nutrition, "getFoodValues" | "setFoodValues"> {
  const { storage, catalog, now } = deps;

  async function foodOf(context: RequestContext, food_id: FoodId) {
    const [view] = await catalog.getFoods(context, { ids: [food_id] });
    return view ?? fail({ code: "food_not_found", food_id });
  }

  async function read(tx: NutritionTransaction, food_id: FoodId): Promise<FoodValues> {
    const food = await tx.getFood(food_id);
    const rows = food === null ? [] : await tx.listValues(food_id);
    return { food_id, values: inOrder(rows.map(valueOf)), updated_at: food?.updated_at ?? null };
  }

  function amountPer100(value: number, field: string): Per100 {
    try {
      return per100.of(value);
    } catch (error) {
      if (error instanceof AmountError) {
        return fail({ code: "invalid_input", field, reason: error.code });
      }
      throw error;
    }
  }

  return {
    async getFoodValues(context, raw) {
      requirePermission(context, "nutrition:read");
      const { food_id } = parseInput(GetFoodValuesInput, raw);
      await requireTracking(storage, context);
      await foodOf(context, food_id);
      return storage.transaction((tx) => read(tx, food_id));
    },

    async setFoodValues(context, raw) {
      requirePermission(context, "nutrition:write");
      const input = parseInput(SetFoodValuesInput, raw);
      await requireTracking(storage, context);
      const view = await foodOf(context, input.food_id);
      // A category's values are its USDA estimate, which only comes with the import.
      if (view.kind === "category") {
        fail({ code: "invalid_input", field: "food_id", reason: "category" });
      }
      if (view.product.prepared) {
        fail({ code: "food_is_dish", food_id: input.food_id });
      }
      const values = inOrder(
        input.values.map((value, index) => {
          const amount = amountPer100(value.per_100, `values.${String(index)}.per_100`);
          const max = mostPer100g(value.code);
          // The food's own measure is stored as null, so a value of it never needs converting.
          const per_measure = value.per_measure === view.food.measure ? null : value.per_measure;
          if ((per_measure ?? view.food.measure) === "g" && value.per_100 > max) {
            fail({ code: "value_too_large", nutrient: value.code, max });
          }
          return { code: value.code, per_100: amount, per_measure, source: value.source };
        }),
      );
      return storage.transaction(async (tx) => {
        const before = await read(tx, input.food_id);
        // The same again (a retry of a save that went through) changes nothing and needs no version.
        if (JSON.stringify(before.values) === JSON.stringify(values)) {
          return before;
        }
        if (before.updated_at !== input.expected_updated_at) {
          fail({ code: "changed_since_read", current_updated_at: before.updated_at });
        }
        const stamp = now();
        const existing = await tx.getFood(input.food_id);
        const updated_at = existing === null ? stamp : nextVersion(stamp, existing.updated_at);
        const food = { food_id: input.food_id, created_at: existing?.created_at ?? stamp, updated_at };
        await (existing === null ? tx.insertFood(food) : tx.updateFood(food));
        await tx.setValues(
          input.food_id,
          values.map(({ code, per_100, per_measure, source }) => ({ food_id: input.food_id, nutrient_code: code, per_100, per_measure, source, is_estimate: false, created_at: stamp, updated_at: stamp })),
        );
        await publish(tx, stamp, { type: "nutrition.food_values.changed", subject: input.food_id, data: {} });
        return { food_id: input.food_id, values, updated_at };
      });
    },
  };
}
