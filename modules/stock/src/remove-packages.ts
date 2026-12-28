// Taking packages out of stock (D8, D9, D10). A package leaves whole, whatever amount was left on it: the
// amount is logged on the movement, which is how drift (the estimate being off) shows up later (D15).
// A scan-out removes the product's package that deductions would draw from next (`order.ts`), so a
// "probably empty" package goes first. Nothing is deleted: the package stays, marked removed.
// Taking back a wrong add (D16) removes a package too, but as neither used up nor binned.
import { RemovePackageInput, ScanOutInput, UndoAddInput } from "@gramstock/stock-contract/inputs";
import type { Stock } from "@gramstock/stock-contract/api";
import type { CatalogForStock } from "@gramstock/stock-contract/catalog-port";
import type { PackageRecord, RemovedAs } from "@gramstock/stock-contract/records";
import type { StockStorage, StockTransaction } from "@gramstock/stock-contract/storage";
import type { Timestamp } from "@gramstock/shared/dates";
import type { MovementId } from "@gramstock/shared/ids";
import type { RequestContext } from "@gramstock/shared/request-context";
import { foodOf } from "./catalog-access.ts";
import { publish } from "./events.ts";
import { earlierMovement, movementOf } from "./movements.ts";
import { drawOrder } from "./order.ts";
import { fail, nextVersion, parseInput, requirePermission } from "./support.ts";

export interface RemoveDeps {
  readonly storage: StockStorage;
  readonly catalog: CatalogForStock;
  readonly now: () => Timestamp;
}

export type RemoveOperations = Pick<Stock, "removePackage" | "scanOut" | "undoAdd">;

export function removeOperations({ storage, catalog, now }: RemoveDeps): RemoveOperations {
  /** Marks a live package removed and logs how much was left on it. */
  async function takeOut(tx: StockTransaction, context: RequestContext, row: PackageRecord, movement: MovementId, as: RemovedAs): Promise<PackageRecord> {
    const stamp = now();
    const removed: PackageRecord = { ...row, removed_at: stamp, removed_as: as, updated_at: nextVersion(stamp, row.updated_at) };
    await tx.updatePackage(removed);
    await tx.insertMovement(movementOf(context, stamp, { id: movement, package_id: row.id, kind: "remove", amount: row.remaining }));
    await publish(tx, stamp, { type: "stock.package.changed", subject: row.id, data: { product_id: row.product_id } });
    return removed;
  }

  return {
    async removePackage(context, raw) {
      requirePermission(context, "stock:write");
      const input = parseInput(RemovePackageInput, raw);
      return storage.transaction(async (tx) => {
        const row = await tx.getPackage(input.package_id);
        if (row === null) {
          return fail({ code: "package_not_found", package_id: input.package_id });
        }
        const earlier = await earlierMovement(tx, input.movement_id, (movement) => movement.package_id === row.id && movement.kind === "remove");
        if (earlier !== null) {
          return row;
        }
        if (row.removed_at !== null) {
          return fail({ code: "package_removed", package_id: row.id });
        }
        return takeOut(tx, context, row, input.movement_id, input.removed_as);
      });
    },

    async undoAdd(context, raw) {
      requirePermission(context, "stock:write");
      const input = parseInput(UndoAddInput, raw);
      return storage.transaction(async (tx) => {
        const row = await tx.getPackage(input.package_id);
        if (row === null) {
          return fail({ code: "package_not_found", package_id: input.package_id });
        }
        const earlier = await earlierMovement(tx, input.movement_id, (movement) => movement.package_id === row.id && movement.kind === "undo");
        if (earlier !== null) {
          return row;
        }
        if (row.removed_at !== null) {
          return fail({ code: "package_removed", package_id: row.id });
        }
        const [added, ...since] = await tx.listMovements(row.id);
        // A corrected product size isn't a change anyone made to the package.
        if (added === undefined || since.some((movement) => movement.kind !== "set_size")) {
          return fail({ code: "package_changed_since_added", package_id: row.id });
        }
        const stamp = now();
        const removed: PackageRecord = { ...row, removed_at: stamp, removed_as: null, updated_at: nextVersion(stamp, row.updated_at) };
        await tx.updatePackage(removed);
        await tx.insertMovement(movementOf(context, stamp, { id: input.movement_id, package_id: row.id, kind: "undo", reverses_id: added.id }));
        await publish(tx, stamp, { type: "stock.package.changed", subject: row.id, data: { product_id: row.product_id } });
        return removed;
      });
    },

    async scanOut(context, raw) {
      requirePermission(context, "stock:write");
      const input = parseInput(ScanOutInput, raw);
      // Archived products can still be scanned out: their packages are still on the shelf.
      const view = await foodOf(catalog, context, input.product_id);
      if (view.kind !== "product") {
        return fail({ code: "not_a_product", food_id: input.product_id });
      }
      return storage.transaction(async (tx) => {
        const earlier = await earlierMovement(tx, input.movement_id, (movement) => movement.kind === "remove");
        if (earlier !== null) {
          const done = await tx.getPackage(earlier.package_id);
          return done?.product_id === input.product_id ? done : fail({ code: "movement_id_in_use", movement_id: input.movement_id });
        }
        const live = await tx.listPackages({ productIds: [input.product_id], liveOnly: true });
        const [next] = live.sort(drawOrder);
        if (next === undefined) {
          return fail({ code: "no_package_to_remove", product_id: input.product_id });
        }
        return takeOut(tx, context, next, input.movement_id, input.removed_as);
      });
    },
  };
}
