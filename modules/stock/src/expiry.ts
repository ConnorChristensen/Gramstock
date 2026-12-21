// The expiring-soon, overdue and expired list (C1, D14). A **best-before** date that has passed makes a
// package overdue (usually still fine: check it); a **use-by** date that has passed makes it expired (bin
// it). Which one a package is comes from its product's date type, read now: the date type is not stored on
// the package, so changing a food's date type changes how its packages are listed. A package with no date
// never appears, and neither do packages of a food that doesn't expire. "Today" is the household's day.
// The daily reminder (the other half of D14) is not built yet.
import { ExpiryListInput } from "@gramstock/stock-contract/inputs";
import type { ExpiryItem, ExpiryStatus } from "@gramstock/stock-contract/inputs";
import type { Stock } from "@gramstock/stock-contract/api";
import type { CatalogForStock } from "@gramstock/stock-contract/catalog-port";
import type { DateType, PackageRecord } from "@gramstock/stock-contract/records";
import type { StockStorage } from "@gramstock/stock-contract/storage";
import { daysBetween } from "@gramstock/shared/dates";
import type { Timestamp } from "@gramstock/shared/dates";
import type { FoodId } from "@gramstock/shared/ids";
import { treeOf } from "./catalog-access.ts";
import type { FoodTree } from "./catalog-access.ts";
import { isInStock, drawOrder } from "./order.ts";
import { resolveShelfLife, valueOf } from "./shelf-life.ts";
import { parseInput, requirePermission, todayFor } from "./support.ts";

export interface ExpiryDeps {
  readonly storage: StockStorage;
  readonly catalog: CatalogForStock;
  readonly now: () => Timestamp;
}

export type ExpiryOperations = Pick<Stock, "expiryList">;

/** How a package with `daysLeft` days to its date stands, or null if it isn't listed. */
function statusOf(dateType: DateType | null, daysLeft: number, withinDays: number): ExpiryStatus | null {
  if (daysLeft < 0) {
    return dateType === "use_by" ? "expired" : dateType === "best_before" ? "overdue" : "unknown_type";
  }
  return daysLeft <= withinDays ? "expiring_soon" : null;
}

export function expiryOperations({ storage, catalog, now }: ExpiryDeps): ExpiryOperations {
  return {
    async expiryList(context, raw) {
      requirePermission(context, "stock:read");
      const input = parseInput(ExpiryListInput, raw);
      const household = context.household;
      const today = todayFor(context, now());

      const rows = (await storage.transaction((tx) => tx.listPackages(household, { productIds: null, liveOnly: true }))).filter(
        (row) => isInStock(row) && row.date !== null,
      );
      const trees: FoodTree[] = [];
      for (const product of new Set(rows.map((row) => row.product_id))) {
        trees.push(await treeOf(catalog, context, product));
      }
      const dateTypes = await storage.transaction(async (tx) => {
        const found = new Map<FoodId, DateType | null>();
        for (const tree of trees) {
          found.set(tree.food, valueOf((await resolveShelfLife(tx, household, tree)).date_type));
        }
        return found;
      });

      const listed: { row: PackageRecord; item: ExpiryItem }[] = [];
      for (const row of rows) {
        const dateType = dateTypes.get(row.product_id) ?? null;
        if (row.date === null || dateType === "none") {
          continue;
        }
        const daysLeft = daysBetween(today, row.date);
        const status = statusOf(dateType, daysLeft, input.within_days);
        if (status !== null) {
          listed.push({ row, item: { package: row, status, date_type: dateType, days_left: daysLeft } });
        }
      }
      listed.sort((a, b) => a.item.days_left - b.item.days_left || drawOrder(a.row, b.row));
      return { today, items: listed.map((entry) => entry.item) };
    },
  };
}
