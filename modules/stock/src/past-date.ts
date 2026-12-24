// Packages past their date (C1, D7a, E8). Which kind of date passed comes from the product's date type, read
// now, as for the expiry list. A package whose date type is unknown still has a date that passed, so it counts
// as past its date; one of a food that doesn't expire never does.
import type { AvailableManyInput, PastDate } from "@gramstock/stock-contract/inputs";
import type { CatalogForStock } from "@gramstock/stock-contract/catalog-port";
import type { DateType, PackageRecord } from "@gramstock/stock-contract/records";
import type { StockStorage } from "@gramstock/stock-contract/storage";
import { compareDates } from "@gramstock/shared/dates";
import type { LocalDate } from "@gramstock/shared/dates";
import type { FoodId, PackageId } from "@gramstock/shared/ids";
import type { RequestContext } from "@gramstock/shared/request-context";
import { treeOf } from "./catalog-access.ts";
import type { FoodTree } from "./catalog-access.ts";
import { resolveShelfLife, valueOf } from "./shelf-life.ts";

/** What a date that has passed means, or null for a food that doesn't expire. */
export function pastDateOf(dateType: DateType | null): PastDate | null {
  switch (dateType) {
    case "use_by":
      return "expired";
    case "best_before":
      return "overdue";
    case null:
      return "unknown_type";
    case "none":
      return null;
  }
}

export function datePassed(row: PackageRecord, today: LocalDate): boolean {
  return row.date !== null && compareDates(row.date, today) < 0;
}

/** Those of the packages that are past their date, with what that means. */
export async function pastDates(
  { storage, catalog }: { readonly storage: StockStorage; readonly catalog: CatalogForStock },
  context: RequestContext,
  rows: readonly PackageRecord[],
  today: LocalDate,
): Promise<Map<PackageId, PastDate>> {
  const passed = rows.filter((row) => datePassed(row, today));
  const trees: FoodTree[] = [];
  for (const product of new Set(passed.map((row) => row.product_id))) {
    trees.push(await treeOf(catalog, context, product));
  }
  const meaning = new Map<FoodId, PastDate | null>();
  if (trees.length > 0) {
    await storage.transaction(async (tx) => {
      for (const tree of trees) {
        meaning.set(tree.food, pastDateOf(valueOf((await resolveShelfLife(tx, tree)).date_type)));
      }
    });
  }
  return new Map(passed.flatMap((row) => {
    const past = meaning.get(row.product_id) ?? null;
    return past === null ? [] : [[row.id, past] as const];
  }));
}

/** Whether a package counts when only packages with these dates do. */
export function countsWith(dates: NonNullable<AvailableManyInput["dates"]>, past: PastDate | undefined): boolean {
  switch (dates) {
    case "any":
      return true;
    case "not_expired":
      return past !== "expired";
    case "in_date":
      return past === undefined;
  }
}
