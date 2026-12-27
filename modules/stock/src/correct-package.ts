// Correcting a package by hand (D18): the amount left in it, or its date. Each writes a movement that keeps what it replaced, so
// the history holds. A new date counts as printed. A loose package has no other full size than what is in it, so its size follows
// the amount. Typing less than a full sealed package holds opens it, as taking some out would (D5).
import { SetPackageAmountInput, SetPackageDateInput } from "@gramstock/stock-contract/inputs";
import type { Stock } from "@gramstock/stock-contract/api";
import type { CatalogForStock } from "@gramstock/stock-contract/catalog-port";
import type { MovementKind, PackageRecord } from "@gramstock/stock-contract/records";
import type { StockStorage } from "@gramstock/stock-contract/storage";
import type { Timestamp } from "@gramstock/shared/dates";
import { MovementId, newId } from "@gramstock/shared/ids";
import type { PackageId } from "@gramstock/shared/ids";
import type { RequestContext } from "@gramstock/shared/request-context";
import { amountIn } from "./amounts.ts";
import { foodOf, treeOf } from "./catalog-access.ts";
import { planDate } from "./change-state.ts";
import { publish } from "./events.ts";
import { earlierMovement, movementOf } from "./movements.ts";
import { resolveShelfLife, valueOf } from "./shelf-life.ts";
import { fail, nextVersion, parseInput, requirePermission, todayFor } from "./support.ts";

export interface CorrectDeps {
  readonly storage: StockStorage;
  readonly catalog: CatalogForStock;
  readonly now: () => Timestamp;
}

export type CorrectOperations = Pick<Stock, "setPackageAmount" | "setPackageDate">;

export function correctOperations({ storage, catalog, now }: CorrectDeps): CorrectOperations {
  /** The package's product, its view and its place in the catalog's tree, learnt before the transaction. */
  async function productOf(context: RequestContext, packageId: PackageId) {
    const seen = await storage.transaction((tx) => tx.getPackage(packageId));
    if (seen === null) {
      return fail({ code: "package_not_found", package_id: packageId });
    }
    const view = await foodOf(catalog, context, seen.product_id);
    if (view.kind !== "product") {
      return fail({ code: "not_a_product", food_id: seen.product_id });
    }
    return { view, tree: await treeOf(catalog, context, seen.product_id) };
  }

  return {
    async setPackageAmount(context, raw) {
      requirePermission(context, "stock:write");
      const input = parseInput(SetPackageAmountInput, raw);
      const { view, tree } = await productOf(context, input.package_id);
      const amount = amountIn(view.food.measure, input.amount, "amount");

      return storage.transaction(async (tx) => {
        const row = await tx.getPackage(input.package_id);
        if (row === null) {
          return fail({ code: "package_not_found", package_id: input.package_id });
        }
        if ((await earlierMovement(tx, input.movement_id, (movement) => movement.package_id === row.id && movement.kind === "set_amount")) !== null) {
          return row;
        }
        if (row.removed_at !== null) {
          return fail({ code: "package_removed", package_id: row.id });
        }
        const { loose } = view.product;
        if (!loose && amount > row.size) {
          return fail({ code: "amount_exceeds_size", package_id: row.id });
        }
        const stamp = now();
        const opens = !loose && row.opened_at === null && amount < row.size;
        const plan = opens ? planDate("open", row, await resolveShelfLife(tx, tree), todayFor(context, stamp)) : { date: row.date, origin: row.date_origin };
        const changed: PackageRecord = {
          ...row,
          size: loose ? amount : row.size,
          remaining: amount,
          opened_at: opens ? stamp : row.opened_at,
          date: plan.date,
          date_origin: plan.origin,
          updated_at: nextVersion(stamp, row.updated_at),
        };
        await tx.updatePackage(changed);
        const log = (id: MovementId, kind: MovementKind, more: Partial<Parameters<typeof movementOf>[2]>) => tx.insertMovement(movementOf(context, stamp, { ...more, id, package_id: row.id, kind }));
        if (opens) {
          await log(newId(MovementId), "open", { previous_date: row.date, previous_date_origin: row.date_origin });
        }
        // The amount it had before, which with the new one is the drift this corrected (D15).
        await log(input.movement_id, "set_amount", { amount: row.remaining });
        await publish(tx, stamp, { type: "stock.package.changed", subject: row.id, data: { product_id: row.product_id } });
        return changed;
      });
    },

    async setPackageDate(context, raw) {
      requirePermission(context, "stock:write");
      const input = parseInput(SetPackageDateInput, raw);
      const { tree } = await productOf(context, input.package_id);

      return storage.transaction(async (tx) => {
        const row = await tx.getPackage(input.package_id);
        if (row === null) {
          return fail({ code: "package_not_found", package_id: input.package_id });
        }
        if ((await earlierMovement(tx, input.movement_id, (movement) => movement.package_id === row.id && movement.kind === "set_date")) !== null) {
          return row;
        }
        if (row.removed_at !== null) {
          return fail({ code: "package_removed", package_id: row.id });
        }
        const dateType = valueOf((await resolveShelfLife(tx, tree)).date_type);
        if (dateType === null) {
          return fail({ code: "date_type_required", product_id: row.product_id });
        }
        if (dateType === "none") {
          return fail({ code: "food_does_not_expire", product_id: row.product_id });
        }
        const stamp = now();
        const changed: PackageRecord = { ...row, date: input.date, date_origin: "printed", updated_at: nextVersion(stamp, row.updated_at) };
        await tx.updatePackage(changed);
        await tx.insertMovement(movementOf(context, stamp, { id: input.movement_id, package_id: row.id, kind: "set_date", previous_date: row.date, previous_date_origin: row.date_origin }));
        await publish(tx, stamp, { type: "stock.package.changed", subject: row.id, data: { product_id: row.product_id } });
        return changed;
      });
    },
  };
}
