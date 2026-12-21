// What the stock table shows, worked out from the API's answers: one row per product (and per section), its total, how many
// packages are open, the next date and the worst expiry status. Pure functions, so they are tested without a screen.
import type { Measure } from "@gramstock/shared/amounts/shared";
import type { FoodId, PackageId } from "@gramstock/shared/ids";
import { foldText } from "@gramstock/shared/text";

/** One package as the stock API sends it. */
export interface PackageRow {
  readonly id: PackageId;
  readonly product_id: FoodId;
  readonly size: number;
  readonly remaining: number;
  readonly opened_at: string | null;
  readonly frozen: boolean;
  readonly date: string | null;
}

export type Status = "expired" | "overdue" | "expiring_soon";

export interface Product {
  readonly name: string;
  readonly measure: Measure;
}

export interface StockRow {
  readonly key: string;
  readonly productId: FoodId;
  readonly product: Product;
  readonly packages: readonly PackageRow[];
  /** The sum of what is left in the packages that are not probably empty. */
  readonly amount: number;
  /** How many packages are open (not counting probably empty ones). */
  readonly opened: number;
  /** The earliest date among the packages that are not probably empty. */
  readonly nextDate: string | null;
  /** The worst status among them. */
  readonly status: Status | null;
}

const SEVERITY: Record<Status, number> = { expiring_soon: 1, overdue: 2, expired: 3 };

/** Sums amounts of up to three decimals without floating-point crumbs. */
export function sum(values: readonly number[]): number {
  return Math.round(values.reduce((total, value) => total + value * 1000, 0)) / 1000;
}

/** The rows of one section (frozen or not): the packages in it, grouped by product. A product the catalog did not answer for is left out. */
export function buildRows(
  packages: readonly PackageRow[],
  products: ReadonlyMap<FoodId, Product>,
  statuses: ReadonlyMap<PackageId, Status | null>,
  frozen: boolean,
): StockRow[] {
  const byProduct = new Map<FoodId, PackageRow[]>();
  for (const row of packages) {
    if (row.frozen === frozen) {
      byProduct.set(row.product_id, [...(byProduct.get(row.product_id) ?? []), row]);
    }
  }
  const rows: StockRow[] = [];
  for (const [productId, group] of byProduct) {
    const product = products.get(productId);
    if (product === undefined) {
      continue;
    }
    const counted = group.filter((row) => row.remaining > 0);
    const dates = counted.flatMap((row) => (row.date === null ? [] : [row.date])).sort();
    let status: Status | null = null;
    for (const row of counted) {
      const own = statuses.get(row.id) ?? null;
      if (own !== null && (status === null || SEVERITY[own] > SEVERITY[status])) {
        status = own;
      }
    }
    rows.push({
      key: `${frozen ? "frozen" : "fresh"}:${productId}`,
      productId,
      product,
      packages: group,
      amount: sum(counted.map((row) => row.remaining)),
      opened: counted.filter((row) => row.opened_at !== null).length,
      nextDate: dates[0] ?? null,
      status,
    });
  }
  return rows;
}

export type SortBy = "name" | "date";

/** By name (the language's own order), or by next date with the soonest first and foods without a date last; ties by name. */
export function sortRows(rows: readonly StockRow[], by: SortBy, locale: string): StockRow[] {
  const collator = new Intl.Collator(locale);
  const byName = (a: StockRow, b: StockRow) => collator.compare(a.product.name, b.product.name);
  return [...rows].sort((a, b) => {
    if (by === "date" && a.nextDate !== b.nextDate) {
      if (a.nextDate === null) {
        return 1;
      }
      if (b.nextDate === null) {
        return -1;
      }
      return a.nextDate < b.nextDate ? -1 : 1;
    }
    return byName(a, b);
  });
}

export type Filter = "all" | Status;

/** Whether a row passes the search box (case and accents ignored) and the status filter. */
export function passes(row: StockRow, search: string, filter: Filter): boolean {
  const wanted = foldText(search.trim());
  const nameMatches = wanted === "" || foldText(row.product.name).includes(wanted);
  return nameMatches && (filter === "all" || row.status === filter);
}

/** Whole days from `today` to `date` (both `YYYY-MM-DD`): negative once the date has passed. */
export function daysBetween(today: string, date: string): number {
  return Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
}
