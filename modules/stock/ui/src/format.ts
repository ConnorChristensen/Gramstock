// Formatting for the stock screens, all through `Intl` with the person's locale (ERD section 13, rule 3).
// Amounts arrive in g or ml; a large one is shown in kg or L, which is display only.
import type { Measure } from "@gramstock/shared/amounts/shared";

export function formatAmount(value: number, measure: Measure, locale: string): string {
  const large = value >= 1000;
  const unit = measure === "g" ? (large ? "kilogram" : "gram") : large ? "liter" : "milliliter";
  return new Intl.NumberFormat(locale, { style: "unit", unit, maximumFractionDigits: 3 }).format(large ? value / 1000 : value);
}

/** A household-local date (`2027-01-15`) as text. It has no time zone, so it is read and written as UTC and never shifts a day. */
export function formatDate(date: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
}
