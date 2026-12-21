// The order packages are drawn from (D7, D8, D10): the one rule that decides what a scan-out removes and,
// later, what cooking deducts from. A package waiting for a scan-out ("probably empty", at 0) comes first,
// then opened ones, then the soonest date, with frozen packages last of all. Packages with no date come
// after dated ones, and the oldest package (the smaller ID) breaks any tie, so the order is always the same.
// The first three steps follow the order Grocy takes stock in (opened first, then soonest date); frozen
// last and probably-empty first are Gramstock's own (decisions/stock.md).
import { compareDates } from "@gramstock/shared/dates";
import type { PackageRecord } from "@gramstock/stock-contract/records";

function rank(row: PackageRecord): number[] {
  return [row.remaining === 0 ? 0 : 1, row.frozen ? 1 : 0, row.opened_at === null ? 1 : 0];
}

/** Negative if `a` is drawn before `b`. */
export function drawOrder(a: PackageRecord, b: PackageRecord): number {
  const first = rank(a);
  const second = rank(b);
  for (const [index, step] of first.entries()) {
    const other = second[index] ?? 0;
    if (step !== other) {
      return step - other;
    }
  }
  if (a.date !== b.date) {
    if (a.date === null) {
      return 1;
    }
    if (b.date === null) {
      return -1;
    }
    return compareDates(a.date, b.date);
  }
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** D10: a live package at 0 is "probably empty": it doesn't count as stock and is the next one a scan-out removes. */
export function isProbablyEmpty(row: PackageRecord): boolean {
  return row.removed_at === null && row.remaining === 0;
}

/** A live package that counts as stock: not removed and not probably empty. */
export function isInStock(row: PackageRecord): boolean {
  return row.removed_at === null && row.remaining > 0;
}
