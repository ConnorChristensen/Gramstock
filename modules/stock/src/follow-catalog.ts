// Following the catalog's events (ERD section 12). The one stock reacts to: a product's package size was corrected (D18), so its
// sealed, full packages of the old size take the new one, since another size is another product (B3). Opened packages keep what was
// in them. Handling an event again changes nothing.
import type { CatalogEvent } from "@gramstock/catalog-contract/events";
import type { CatalogForStock } from "@gramstock/stock-contract/catalog-port";
import type { PackageAmount } from "@gramstock/stock-contract/records";
import type { StockStorage, StockTransaction } from "@gramstock/stock-contract/storage";
import type { Timestamp } from "@gramstock/shared/dates";
import { MAX_EVENTS_PER_PAGE } from "@gramstock/shared/events";
import { FoodId, MovementId, newId } from "@gramstock/shared/ids";
import type { RequestContext } from "@gramstock/shared/request-context";
import { foodOf } from "./catalog-access.ts";
import { publish } from "./events.ts";
import { movementOf } from "./movements.ts";
import { nextVersion, requirePermission } from "./support.ts";

export interface FollowDeps {
  readonly storage: StockStorage;
  readonly catalog: CatalogForStock;
  readonly now: () => Timestamp;
}

interface Resize {
  readonly product: FoodId;
  readonly from: number;
  readonly to: PackageAmount;
}

export function followOperations({ storage, catalog, now }: FollowDeps) {
  /** What an event asks of stock, if anything, with the product as it is now. */
  async function resizeOf(context: RequestContext, event: CatalogEvent): Promise<Resize | null> {
    if (event.type !== "catalog.food.changed" || event.data["previous_package_size"] === undefined) {
      return null;
    }
    const view = await foodOf(catalog, context, FoodId.parse(event.subject));
    if (view.kind !== "product" || view.product.loose || view.product.package_size === null) {
      return null;
    }
    return { product: view.food.id, from: Number(event.data["previous_package_size"]), to: view.product.package_size };
  }

  async function resize(tx: StockTransaction, context: RequestContext, { product, from, to }: Resize): Promise<void> {
    const stamp = now();
    for (const row of await tx.listPackages({ productIds: [product], liveOnly: true })) {
      if (row.opened_at !== null || row.size !== from || row.remaining !== row.size || row.size === to) {
        continue;
      }
      await tx.updatePackage({ ...row, size: to, remaining: to, updated_at: nextVersion(stamp, row.updated_at) });
      // Nobody did this to the package, so the movement names no person.
      await tx.insertMovement({ ...movementOf(context, stamp, { id: newId(MovementId), package_id: row.id, kind: "set_size", amount: row.size }), person_id: null });
      await publish(tx, stamp, { type: "stock.package.changed", subject: row.id, data: { product_id: row.product_id } });
    }
  }

  return {
    /** Handles the catalog's events since the last one handled. */
    async followCatalog(context: RequestContext): Promise<void> {
      requirePermission(context, "stock:write");
      for (;;) {
        const after = await storage.transaction((tx) => tx.getLastHandled("catalog"));
        const events = await catalog.listEvents(context, { after, limit: MAX_EVENTS_PER_PAGE });
        const last = events.at(-1);
        if (last === undefined) {
          return;
        }
        const resizes: Resize[] = [];
        for (const event of events) {
          const wanted = await resizeOf(context, event);
          if (wanted !== null) {
            resizes.push(wanted);
          }
        }
        await storage.transaction(async (tx) => {
          for (const wanted of resizes) {
            await resize(tx, context, wanted);
          }
          await tx.putLastHandled("catalog", last.id);
        });
      }
    },
  };
}
