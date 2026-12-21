// What stock has of a food (D4, D10, B9a): the sum of the remaining amounts of its live packages that
// aren't "probably empty". A category's stock is the sum over every product inside it, each counted once
// however many sub-categories it sits in (the catalog's `descendants` lists each once). Nothing is stored:
// totals are computed on read (ERD rule 6.10).
// A product measured the other way from its category (ml in a category of g) can't be added without a
// density, and an assumed one is never used for stock totals (B ERD): it is left out and named.
import { FoodIdInput, InStockProductsInput } from "@gramstock/stock-contract/inputs";
import type { AvailableView } from "@gramstock/stock-contract/inputs";
import type { Stock } from "@gramstock/stock-contract/api";
import type { CatalogForStock } from "@gramstock/stock-contract/catalog-port";
import type { StockStorage } from "@gramstock/stock-contract/storage";
import type { Measure } from "@gramstock/shared/amounts/shared";
import type { FoodId } from "@gramstock/shared/ids";
import { sumIn } from "./amounts.ts";
import { foodOf, viaCatalog } from "./catalog-access.ts";
import { isInStock, isProbablyEmpty } from "./order.ts";
import { parseInput, requirePermission } from "./support.ts";

export interface AvailabilityDeps {
  readonly storage: StockStorage;
  readonly catalog: CatalogForStock;
}

export type AvailabilityOperations = Pick<Stock, "available" | "inStockProducts">;

export function availabilityOperations({ storage, catalog }: AvailabilityDeps): AvailabilityOperations {
  return {
    async available(context, raw) {
      requirePermission(context, "stock:read");
      const input = parseInput(FoodIdInput, raw);
      const household = context.household;
      const view = await foodOf(catalog, context, input.food_id);
      const measure = view.food.measure;
      const products: { id: FoodId; measure: Measure }[] =
        view.kind === "product"
          ? [{ id: input.food_id, measure }]
          : (await viaCatalog(() => catalog.descendants(context, { id: input.food_id })))
              .filter((inside) => inside.kind === "product")
              .map((inside) => ({ id: inside.food.id, measure: inside.food.measure }));

      return storage.transaction(async (tx): Promise<AvailableView> => {
        if ((await tx.getUntrackedFood(household, input.food_id)) !== null) {
          return { status: "not_stocked", food_id: input.food_id };
        }
        const rows = await tx.listPackages(household, { productIds: products.map((product) => product.id), liveOnly: true });
        const sameMeasure = new Set(products.filter((product) => product.measure === measure).map((product) => product.id));

        let thousandths = 0;
        let packages = 0;
        let probablyEmpty = 0;
        const leftOut = new Map<FoodId, Measure>();
        for (const row of rows) {
          if (!sameMeasure.has(row.product_id)) {
            const other = products.find((product) => product.id === row.product_id);
            if (other !== undefined && isInStock(row)) {
              leftOut.set(other.id, other.measure);
            }
          } else if (isProbablyEmpty(row)) {
            probablyEmpty += 1;
          } else {
            thousandths += row.remaining;
            packages += 1;
          }
        }
        return {
          status: "stocked",
          food_id: input.food_id,
          measure,
          amount: sumIn(measure, thousandths),
          packages,
          probably_empty: probablyEmpty,
          left_out: Array.from(leftOut, ([product_id, otherMeasure]) => ({ product_id, measure: otherMeasure })),
        };
      });
    },

    async inStockProducts(context, raw) {
      requirePermission(context, "stock:read");
      const input = parseInput(InStockProductsInput, raw);
      const rows = await storage.transaction((tx) => tx.listPackages(context.household, { productIds: input.among, liveOnly: true }));
      const inStock = new Set(rows.filter(isInStock).map((row) => row.product_id));
      return Array.from(new Set(input.among)).filter((id) => inStock.has(id));
    },
  };
}
