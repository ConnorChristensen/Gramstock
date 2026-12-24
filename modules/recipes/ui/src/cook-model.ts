// What the cook confirmation works out from what is typed, as pure functions. Amounts are summed in whole
// thousandths of a g or ml, so that 1000.3 less 0.1 is exactly 1000.2.
import type { CookPlanWire, PlannedPackageWire } from "@gramstock/recipes-contract/wire";
import { addDays, type LocalDate } from "@gramstock/shared/dates";
import type { DateOrder } from "@gramstock/shared/printed-date";

export type Leftovers = NonNullable<CookPlanWire["stock"]>["leftovers"];

/** A typed amount from 0: up to 3 decimals, either decimal separator. Null when it isn't one. */
export function amountFromZero(text: string): number | null {
  const trimmed = text.trim();
  return /^\d{1,9}([.,]\d{1,3})?$/u.test(trimmed) ? Number(trimmed.replace(",", ".")) : null;
}

export const thousandths = (amount: number): number => Math.round(amount * 1000);
export const difference = (from: number, take: number): number => (thousandths(from) - thousandths(take)) / 1000;

export type Afterwards = { readonly kind: "no_change" | "used_up" } | { readonly kind: "left" | "opened_left"; readonly amount: number };

/** What taking `take` leaves of a package: a sealed one left with some is opened (D5). */
export function afterwards(entry: PlannedPackageWire, take: number, loose: boolean): Afterwards {
  if (take === 0) {
    return { kind: "no_change" };
  }
  const left = difference(entry.package.remaining, take);
  if (left <= 0) {
    return { kind: "used_up" };
  }
  return { kind: entry.package.opened_at === null && !loose ? "opened_left" : "left", amount: left };
}

/** The leftovers' default date (C1, C2): today plus the dish's shelf life for where they go, or none without one. */
export function defaultDate(leftovers: Leftovers, frozen: boolean): { readonly date: LocalDate; readonly days: number } | null {
  const days = frozen ? leftovers.frozen_days : leftovers.sealed_days;
  return days === null ? null : { date: addDays(leftovers.today, days), days };
}

/** A date as it would be typed in the household's order (C6), so the box can hold the default. */
export function printedDateText(date: LocalDate, order: DateOrder): string {
  const [year = "", month = "", day = ""] = date.split("-");
  return (order === "dmy" ? [day, month, year.slice(2)] : [month, day, year.slice(2)]).join("-");
}
