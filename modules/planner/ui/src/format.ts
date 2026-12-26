// Dates and amounts as the planner screens show and read them, in the person's language (ERD section 13, rule 3).
import type { Measure } from "@gramstock/shared/amounts/shared";

/** A date has no time of day, so it is the same in every time zone. */
function dated(date: string): Date {
  return new Date(`${date}T00:00:00Z`);
}

function format(locale: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat(locale, { ...options, timeZone: "UTC" });
}

/** The weekday before the day of the month, as the designs put it: English left to itself writes "5 Thursday". */
function namedDay(date: string, locale: string, weekday: "short" | "long"): string {
  const at = dated(date);
  return `${format(locale, { weekday }).format(at)} ${format(locale, { day: "numeric" }).format(at)}`;
}

/** "Thu 5", the head of a day's column. */
export function shortDay(date: string, locale: string): string {
  return namedDay(date, locale, "short");
}

/** "Thursday 5", as a dialog names a day. */
export function longDay(date: string, locale: string): string {
  return namedDay(date, locale, "long");
}

/** "Saturday". */
export function longWeekday(date: string, locale: string): string {
  return format(locale, { weekday: "long" }).format(dated(date));
}

/** "26 Dec", in the language's own order. */
export function shortDate(date: string, locale: string): string {
  return format(locale, { day: "numeric", month: "short" }).format(dated(date));
}

/** "2–8 March". */
export function weekRange(start: string, end: string, locale: string): string {
  return format(locale, { day: "numeric", month: "long" }).formatRange(dated(start), dated(end));
}

/** The name of a day of the week, from `mon` to `sun`. */
export function weekdayName(day: "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun", locale: string): string {
  // 5 January 1970 was a Monday.
  const offset = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"].indexOf(day);
  return format(locale, { weekday: "long" }).format(new Date(Date.UTC(1970, 0, 5 + offset)));
}

export function amountText(value: number, measure: Measure, locale: string): string {
  return new Intl.NumberFormat(locale, { style: "unit", unit: measure === "g" ? "gram" : "milliliter", maximumFractionDigits: 3 }).format(value);
}

/** A number as it is typed back into a box: no grouping, the locale's decimal separator. */
export function numberText(value: number | null, locale: string): string {
  return value === null ? "" : new Intl.NumberFormat(locale, { useGrouping: false, maximumFractionDigits: 3 }).format(value);
}

/** What was typed as an amount, with a comma or a point; null if it isn't one. Empty is not an amount. */
export function typedAmount(text: string): number | null {
  const trimmed = text.trim();
  return /^\d{1,9}(?:[.,]\d{1,3})?$/u.test(trimmed) ? Number(trimmed.replace(",", ".")) : null;
}

/** Adds amounts of at most three decimals without the leftovers of floating point. */
export function sum(amounts: readonly number[]): number {
  return Math.round(amounts.reduce((total, amount) => total + amount * 1000, 0)) / 1000;
}

/** After the label of a box that has to be filled in; the panel says what it means. */
export const REQUIRED = " *";

/** The symbol of a gram, which is the same in every language. */
export const GRAM = "g";

/** The sign for "times", after a multiplier. */
export const TIMES = "×";
