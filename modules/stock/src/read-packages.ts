// Reading packages and their history (D13, D15).
import { ListPackagesInput, PackageIdInput } from "@gramstock/stock-contract/inputs";
import type { Stock } from "@gramstock/stock-contract/api";
import type { CatalogForStock } from "@gramstock/stock-contract/catalog-port";
import type { StockStorage } from "@gramstock/stock-contract/storage";
import { foodOf } from "./catalog-access.ts";
import { drawOrder } from "./order.ts";
import { fail, parseInput, requirePermission } from "./support.ts";

export interface ReadDeps {
  readonly storage: StockStorage;
  readonly catalog: CatalogForStock;
}

export type ReadOperations = Pick<Stock, "listPackages" | "listMovements">;

export function readOperations({ storage, catalog }: ReadDeps): ReadOperations {
  return {
    async listPackages(context, raw) {
      requirePermission(context, "stock:read");
      const input = parseInput(ListPackagesInput, raw);
      if (input.product_id !== null) {
        await foodOf(catalog, context, input.product_id);
      }
      const productIds = input.product_id === null ? null : [input.product_id];
      const rows = await storage.transaction((tx) => tx.listPackages(context.household, { productIds, liveOnly: !input.include_removed }));
      return rows.sort(drawOrder);
    },

    async listMovements(context, raw) {
      requirePermission(context, "stock:read");
      const input = parseInput(PackageIdInput, raw);
      return storage.transaction(async (tx) => {
        if ((await tx.getPackage(context.household, input.package_id)) === null) {
          return fail({ code: "package_not_found", package_id: input.package_id });
        }
        return tx.listMovements(context.household, input.package_id);
      });
    },
  };
}
