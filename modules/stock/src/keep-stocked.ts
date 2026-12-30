// A category's minimum in stock (B9) and which categories are below theirs (G3). A minimum is the category's own:
// nothing is passed down. Any product inside it, at any depth, counts once, as `available` counts it.
import { KeepStockedInput, SetKeepStockedInput } from "@gramstock/stock-contract/inputs";
import type { KeepStockedView } from "@gramstock/stock-contract/inputs";
import type { Stock } from "@gramstock/stock-contract/api";
import type { CatalogForStock } from "@gramstock/stock-contract/catalog-port";
import type { KeepStockedRecord } from "@gramstock/stock-contract/records";
import type { StockStorage } from "@gramstock/stock-contract/storage";
import type { Timestamp } from "@gramstock/shared/dates";
import { KeepStockedId, newId } from "@gramstock/shared/ids";
import type { FoodId } from "@gramstock/shared/ids";
import type { RequestContext } from "@gramstock/shared/request-context";
import { amountIn } from "./amounts.ts";
import { foodOf, viaCatalog } from "./catalog-access.ts";
import { publish } from "./events.ts";
import { fail, nextVersion, parseInput, requirePermission } from "./support.ts";

export interface KeepStockedDeps {
  readonly storage: StockStorage;
  readonly catalog: CatalogForStock;
  readonly now: () => Timestamp;
  /** What there is of several foods, as `availableMany` answers. */
  readonly available: Stock["availableMany"];
}

export type KeepStockedOperations = Pick<Stock, "keepStocked" | "setKeepStocked" | "belowMinimum">;

function viewOf(food_id: FoodId, row: KeepStockedRecord | null): KeepStockedView {
  return { food_id, min_amount: row?.min_amount ?? null, updated_at: row?.updated_at ?? null };
}

export function keepStockedOperations({ storage, catalog, now, available }: KeepStockedDeps): KeepStockedOperations {
  async function categoryOf(context: RequestContext, id: FoodId) {
    const view = await foodOf(catalog, context, id);
    return view.kind === "category" ? view : fail({ code: "not_a_category", food_id: id });
  }

  return {
    async keepStocked(context, raw) {
      requirePermission(context, "stock:read");
      const { food_id } = parseInput(KeepStockedInput, raw);
      return storage.transaction(async (tx) => viewOf(food_id, await tx.getKeepStocked(food_id)));
    },

    async setKeepStocked(context, raw) {
      requirePermission(context, "stock:write");
      const input = parseInput(SetKeepStockedInput, raw);
      const { food_id } = input;
      // Taking a minimum away needs no food: it must work whatever has become of it.
      const category = input.min_amount === null ? null : await categoryOf(context, food_id);
      const minimum = category === null || input.min_amount === null ? null : amountIn(category.food.measure, input.min_amount, "min_amount");
      return storage.transaction(async (tx) => {
        const existing = await tx.getKeepStocked(food_id);
        // The same again (a retry of an edit that went through) changes nothing and needs no version.
        if ((existing?.min_amount ?? null) === minimum) {
          return viewOf(food_id, existing);
        }
        if (category?.food.archived_at !== null && category !== null) {
          fail({ code: "food_archived", food_id });
        }
        // B9a: a food that is never stocked can't be kept stocked.
        if (minimum !== null && (await tx.getUntrackedFood(food_id)) !== null) {
          fail({ code: "food_not_stocked", food_id });
        }
        if ((existing?.updated_at ?? null) !== input.expected_updated_at) {
          fail({ code: "keep_stocked_changed_since_read", food_id, current_updated_at: existing?.updated_at ?? null });
        }
        const stamp = now();
        let row: KeepStockedRecord | null = null;
        if (minimum === null) {
          await tx.deleteKeepStocked(food_id);
        } else if (existing === null) {
          row = { id: newId(KeepStockedId), food_id, min_amount: minimum, created_at: stamp, updated_at: stamp };
          await tx.insertKeepStocked(row);
        } else {
          row = { ...existing, min_amount: minimum, updated_at: nextVersion(stamp, existing.updated_at) };
          await tx.updateKeepStocked(row);
        }
        await publish(tx, stamp, { type: "stock.keep_stocked.changed", subject: food_id, data: {} });
        return viewOf(food_id, row);
      });
    },

    async belowMinimum(context) {
      requirePermission(context, "stock:read");
      const rules = await storage.transaction((tx) => tx.listKeepStocked());
      if (rules.length === 0) {
        return [];
      }
      // A deleted category's minimum went with it (B18).
      const foods = await viaCatalog(() => catalog.getFoods(context, { ids: rules.map((rule) => rule.food_id) }));
      const kept = new Set(foods.filter((view) => view.kind === "category" && view.food.archived_at === null).map((view) => view.food.id));
      const minimums = new Map(rules.filter((rule) => kept.has(rule.food_id)).map((rule) => [rule.food_id, rule.min_amount]));
      const views = await available(context, { food_ids: [...minimums.keys()] });
      return views.flatMap((view) => {
        const minimum = minimums.get(view.food_id);
        return view.status === "stocked" && minimum !== undefined && view.amount < minimum ? [{ food_id: view.food_id, measure: view.measure, min_amount: minimum, amount: view.amount }] : [];
      });
    },
  };
}
