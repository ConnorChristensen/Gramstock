// Amounts and numbers as the recipe screens show them, through `Intl` with the person's locale (ERD section 13, rule 3).
// The recipe designs keep grams and millilitres past 1000 ("1,500 g"), unlike stock's kg and L.
import type { Measure } from "@gramstock/shared/amounts/shared";

export function amountText(value: number, measure: Measure, locale: string, fractionDigits = 3): string {
  return new Intl.NumberFormat(locale, { style: "unit", unit: measure === "g" ? "gram" : "milliliter", maximumFractionDigits: fractionDigits }).format(value);
}

/** A scaled amount, rounded for the kitchen: whole from 10 up, one decimal below, so a pinch doesn't become nothing. */
export function scaledText(value: number, measure: Measure, locale: string): string {
  return amountText(value, measure, locale, value >= 10 ? 0 : 1);
}

/** A package's date, "28 Feb 2026". A date has no time of day, so it is the same in every time zone. */
export function dateText(date: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
}

/** A day near this one, "26 Dec", with the year once it isn't this one. */
export function dayText(date: string, today: string, locale: string): string {
  const sameYear = date.slice(0, 4) === today.slice(0, 4);
  return new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: sameYear ? undefined : "numeric", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
}

/** Foods named one after another, "Onions, Beef mince", as the language lists them. */
export function namesText(names: readonly string[], locale: string): string {
  return new Intl.ListFormat(locale, { type: "unit", style: "short" }).format(names);
}

export function unitSymbol(measure: Measure): string {
  return measure;
}

/** A number as it is typed back into a box: no grouping, the locale's decimal separator. */
export function numberText(value: number | null, locale: string): string {
  return value === null ? "" : new Intl.NumberFormat(locale, { useGrouping: false, maximumFractionDigits: 3 }).format(value);
}
