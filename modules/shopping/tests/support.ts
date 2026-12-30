// A fixture for the shopping tests: the module on memory storage, a catalog and a stock that answer from small lists,
// a clock moved by hand, and the request contexts of two people.
import { expect } from "bun:test";
import { CatalogFailure } from "@gramstock/catalog-contract/errors";
import type { FoodView } from "@gramstock/catalog-contract/inputs";
import { FoodRecord } from "@gramstock/catalog-contract/records";
import { AvailableView } from "@gramstock/stock-contract/inputs";
import { timestampFromMillis } from "@gramstock/shared/dates";
import type { Measure } from "@gramstock/shared/amounts/shared";
import { FoodId, newId, PersonId, ShoppingEntryId, UserId } from "@gramstock/shared/ids";
import { RequestContext } from "@gramstock/shared/request-context";
import { ShoppingFailure } from "@gramstock/shopping-contract/errors";
import type { ShoppingError } from "@gramstock/shopping-contract/errors";
import { createMemoryStorage } from "@gramstock/shopping-memory/memory-storage";
import { createShopping } from "../src/shopping.ts";

export function contextFor(person: PersonId = newId(PersonId), permissions = ["shopping:read", "shopping:write"]): RequestContext {
  return RequestContext.parse({ user: newId(UserId), person, locale: "en-GB", time_zone: "Europe/London", role: "member", permissions });
}

export function newFixture() {
  let millis = Date.parse("2026-01-01T10:00:00.000Z");
  const foods = new Map<FoodId, { food: FoodRecord; notStocked: boolean }>();
  const stamp = timestampFromMillis(millis);
  const viewOf = (food: FoodRecord): FoodView => ({ kind: "category", food });

  const shopping = createShopping({
    storage: createMemoryStorage(),
    catalog: {
      getFood: (_context, input) => {
        const id = FoodId.parse(input.id);
        const found = foods.get(id);
        return found === undefined ? Promise.reject(new CatalogFailure({ code: "food_not_found", food_id: id })) : Promise.resolve(viewOf(found.food));
      },
    },
    stock: {
      available: (_context, input) => {
        const food_id = FoodId.parse(input.food_id);
        const answer = AvailableView.parse(
          foods.get(food_id)?.notStocked === true
            ? { status: "not_stocked", food_id }
            : { status: "stocked", food_id, measure: "g", amount: 0, packages: 0, probably_empty: 0, holdings: [] },
        );
        return Promise.resolve(answer);
      },
    },
    now: () => timestampFromMillis(millis),
  });
  const home = contextFor();
  return {
    shopping,
    home,
    advance: (ms: number) => {
      millis += ms;
    },
    /** A food of the stand-in catalog. */
    food: (name: string, options: { measure?: Measure; notStocked?: boolean } = {}) => {
      const id = newId(FoodId);
      const food = FoodRecord.parse({ id, kind: "category", name, measure: options.measure ?? "g", density_g_per_ml: null, density_source: null, unit_weight: null, unit_weight_source: null, image_ref: null, special: null, archived_at: null, created_at: stamp, updated_at: stamp });
      foods.set(id, { food, notStocked: options.notStocked ?? false });
      return id;
    },
    deleteFood: (id: FoodId) => {
      const found = foods.get(id);
      if (found !== undefined) {
        foods.set(id, { ...found, food: { ...found.food, archived_at: stamp } });
      }
    },
    /** Free text on the list. */
    add: (words: string) => shopping.addEntry(home, { id: newId(ShoppingEntryId), free_text: words }),
  };
}

export async function refusal(work: () => Promise<unknown>): Promise<ShoppingError> {
  try {
    await work();
  } catch (error) {
    if (error instanceof ShoppingFailure) {
      return error.error;
    }
    throw error;
  }
  return expect.unreachable("the call was not refused");
}
