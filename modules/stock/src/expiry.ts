// The expiring-soon, overdue and expired list (C1, D14). A **best-before** date that has passed makes a
// package overdue (usually still fine: check it); a **use-by** date that has passed makes it expired (bin
// it). Which one a package is comes from its product's date type, read now: the date type is not stored on
// the package, so changing a food's date type changes how its packages are listed. A package with no date
// never appears, and neither do packages of a food that doesn't expire. "Today" is the household's day.
// The daily reminder (the other half of D14) is not built yet.
import { ExpiryListInput } from "@gramstock/stock-contract/inputs";
import type { ExpiryItem, ExpiryStatus } from "@gramstock/stock-contract/inputs";
import type { Stock } from "@gramstock/stock-contract/api";
import { DEFAULT_EXPIRING_SOON_DAYS } from "@gramstock/stock-contract/records";
import type { DateType, PackageRecord } from "@gramstock/stock-contract/records";
import type { StockStorage } from "@gramstock/stock-contract/storage";
import { daysBetween } from "@gramstock/shared/dates";
import type { Timestamp } from "@gramstock/shared/dates";
import type { FoodId } from "@gramstock/shared/ids";
import { isInStock, drawOrder } from "./order.ts";
import { pastDateOf } from "./past-date.ts";
import { keepingOf } from "./shelf-life.ts";
import { parseInput, requirePermission, todayFor } from "./support.ts";

export interface ExpiryDeps {
  readonly storage: StockStorage;
  readonly now: () => Timestamp;
}

export type ExpiryOperations = Pick<Stock, "expiryList">;

/** How a package with `daysLeft` days to its date stands, or null if it isn't listed. */
function statusOf(dateType: DateType, daysLeft: number, withinDays: number): ExpiryStatus | null {
  if (daysLeft < 0) {
    return pastDateOf(dateType);
  }
  return daysLeft <= withinDays ? "expiring_soon" : null;
}

export function expiryOperations({ storage, now }: ExpiryDeps): ExpiryOperations {
  return {
    async expiryList(context, raw) {
      requirePermission(context, "stock:read");
      const input = parseInput(ExpiryListInput, raw);
      const today = todayFor(context, now());

      const withinDays = input.within_days ?? (await storage.transaction((tx) => tx.getHouseholdSettings()))?.expiring_soon_days ?? DEFAULT_EXPIRING_SOON_DAYS;

      const rows = (await storage.transaction((tx) => tx.listPackages({ productIds: null, liveOnly: true }))).filter(
        (row) => isInStock(row) && row.date !== null,
      );
      const dateTypes = await storage.transaction(async (tx) => {
        const found = new Map<FoodId, DateType>();
        for (const product of new Set(rows.map((row) => row.product_id))) {
          found.set(product, (await keepingOf(tx, product)).date_type);
        }
        return found;
      });

      const listed: { row: PackageRecord; item: ExpiryItem }[] = [];
      for (const row of rows) {
        const dateType = dateTypes.get(row.product_id) ?? "best_before";
        if (row.date === null || dateType === "none") {
          continue;
        }
        const daysLeft = daysBetween(today, row.date);
        const status = statusOf(dateType, daysLeft, withinDays);
        if (status !== null) {
          listed.push({ row, item: { package: row, status, date_type: dateType, days_left: daysLeft } });
        }
      }
      listed.sort((a, b) => a.item.days_left - b.item.days_left || drawOrder(a.row, b.row));
      return { today, items: listed.map((entry) => entry.item) };
    },
  };
}
