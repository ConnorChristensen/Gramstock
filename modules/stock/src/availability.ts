// What stock has of a food (D4, D10, B9a): the sum of the remaining amounts of its live packages that
// aren't "probably empty". A category's stock is the sum over every product inside it, each counted once
// however many sub-categories it sits in (the catalog's `descendants` lists each once). Nothing is stored:
// totals are computed on read (ERD rule 6.9).
// A product measured the other way from its category (ml in a category of g) can't be added without a
// density, and an assumed one is never used for stock totals (B ERD): it is left out and named.
import { AvailableManyInput, FoodIdInput, InStockProductsInput } from "@gramstock/stock-contract/inputs";
import type { AvailableView } from "@gramstock/stock-contract/inputs";
import type { Stock } from "@gramstock/stock-contract/api";
import type { CatalogForStock } from "@gramstock/stock-contract/catalog-port";
import type { PackageRecord } from "@gramstock/stock-contract/records";
import type { StockStorage } from "@gramstock/stock-contract/storage";
import type { Measure } from "@gramstock/shared/amounts/shared";
import type { Timestamp } from "@gramstock/shared/dates";
import type { FoodId, PackageId } from "@gramstock/shared/ids";
import type { RequestContext } from "@gramstock/shared/request-context";
import { sumIn } from "./amounts.ts";
import { viaCatalog } from "./catalog-access.ts";
import { isInStock, isProbablyEmpty } from "./order.ts";
import { countsWith, pastDates } from "./past-date.ts";
import { fail, parseInput, requirePermission, todayFor } from "./support.ts";

export interface AvailabilityDeps {
  readonly storage: StockStorage;
  readonly catalog: CatalogForStock;
  readonly now: () => Timestamp;
}

export type AvailabilityOperations = Pick<Stock, "available" | "availableMany" | "inStockProducts">;

/** A food asked about, and the products whose packages are its stock: itself, or every product inside it. */
export interface Asked {
  readonly id: FoodId;
  readonly measure: Measure;
  readonly products: readonly { readonly id: FoodId; readonly measure: Measure }[];
}

/** One food's stock, from the live packages of the products asked about. */
function viewOf(food: Asked, rows: readonly PackageRecord[]): AvailableView {
  const measures = new Map(food.products.map((product) => [product.id, product.measure]));
  const holdings = new Map<FoodId, { amount: number; frozen: number }>();
  let thousandths = 0;
  let packages = 0;
  let probablyEmpty = 0;
  const leftOut = new Map<FoodId, Measure>();
  for (const row of rows) {
    const measure = measures.get(row.product_id);
    if (measure === undefined) {
      continue;
    }
    if (measure !== food.measure) {
      if (isInStock(row)) {
        leftOut.set(row.product_id, measure);
      }
    } else if (isProbablyEmpty(row)) {
      probablyEmpty += 1;
    } else {
      thousandths += row.remaining;
      packages += 1;
      const held = holdings.get(row.product_id) ?? { amount: 0, frozen: 0 };
      holdings.set(row.product_id, { amount: held.amount + row.remaining, frozen: held.frozen + (row.frozen ? row.remaining : 0) });
    }
  }
  return {
    status: "stocked",
    food_id: food.id,
    measure: food.measure,
    amount: sumIn(food.measure, thousandths),
    packages,
    probably_empty: probablyEmpty,
    left_out: Array.from(leftOut, ([product_id, measure]) => ({ product_id, measure })),
    holdings: Array.from(holdings, ([product_id, held]) => ({ product_id, amount: sumIn(food.measure, held.amount), frozen: sumIn(food.measure, held.frozen) })),
  };
}

/** The foods of these IDs, each once, with the products whose packages are their stock. */
export async function askedOf(catalog: CatalogForStock, context: RequestContext, ids: readonly FoodId[]): Promise<Asked[]> {
  const unique = [...new Set(ids)];
  const found = unique.length === 0 ? [] : await viaCatalog(() => catalog.getFoods(context, { ids: unique }));
  const foods = new Map(found.map((view) => [view.food.id, view]));
  const asked: Asked[] = [];
  for (const id of unique) {
    const view = foods.get(id) ?? fail({ code: "food_not_found", food_id: id });
    const products =
      view.kind === "product"
        ? [{ id, measure: view.food.measure }]
        : (await viaCatalog(() => catalog.descendants(context, { id })))
            .filter((inside) => inside.kind === "product")
            .map((inside) => ({ id: inside.food.id, measure: inside.food.measure }));
    asked.push({ id, measure: view.food.measure, products });
  }
  return asked;
}

export function availabilityOperations({ storage, catalog, now }: AvailabilityDeps): AvailabilityOperations {
  /** The stock of these foods, all read in one transaction, so they describe the same moment. */
  async function viewsOf(context: RequestContext, ids: readonly FoodId[], dates: "any" | "not_expired" | "in_date" = "any", without: readonly PackageId[] = []): Promise<AvailableView[]> {
    const asked = await askedOf(catalog, context, ids);
    const { rows, untracked } = await storage.transaction(async (tx) => {
      const notStocked = new Set<FoodId>();
      for (const food of asked) {
        if ((await tx.getUntrackedFood(food.id)) !== null) {
          notStocked.add(food.id);
        }
      }
      return { rows: await tx.listPackages({ productIds: [...new Set(asked.flatMap((food) => food.products.map((product) => product.id)))], liveOnly: true }), untracked: notStocked };
    });
    const past = dates === "any" ? new Map<PackageId, never>() : await pastDates({ storage, catalog }, context, rows, todayFor(context, now()));
    const counted = rows.filter((row) => countsWith(dates, past.get(row.id)) && !without.includes(row.id));
    return asked.map((food) => (untracked.has(food.id) ? { status: "not_stocked", food_id: food.id } : viewOf(food, counted)));
  }

  return {
    async available(context, raw) {
      requirePermission(context, "stock:read");
      const input = parseInput(FoodIdInput, raw);
      const [view] = await viewsOf(context, [input.food_id]);
      return view ?? fail({ code: "food_not_found", food_id: input.food_id });
    },

    async availableMany(context, raw) {
      requirePermission(context, "stock:read");
      const input = parseInput(AvailableManyInput, raw);
      return viewsOf(context, input.food_ids, input.dates, input.without);
    },

    async inStockProducts(context, raw) {
      requirePermission(context, "stock:read");
      const input = parseInput(InStockProductsInput, raw);
      const rows = await storage.transaction((tx) => tx.listPackages({ productIds: input.among, liveOnly: true }));
      const inStock = new Set(rows.filter(isInStock).map((row) => row.product_id));
      return Array.from(new Set(input.among)).filter((id) => inStock.has(id));
    },
  };
}
