// Formatting for the stock screens, all through `Intl` with the person's locale (ERD section 13, rule 3).
export { formatAmount } from "@gramstock/shared/format-amount";

/** A household-local date (`2027-01-15`) as text. It has no time zone, so it is read and written as UTC and never shifts a day. */
export function formatDate(date: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
}

/** A date as a day and month, with the year only when it is not this one: "27 Dec", "3 Jan 2027". */
export function formatDay(date: string, today: string | null, locale: string): string {
  const sameYear = today !== null && date.slice(0, 4) === today.slice(0, 4);
  return new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }), timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
}

/** A date with its weekday and everything written out, for reading back what was typed. */
export function formatFullDate(date: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: "full", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
}

/** How far away a date is, in the unit a person would use: days up to six weeks, then months, then years. */
export function formatRelative(days: number, locale: string): string {
  const format = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  const size = Math.abs(days);
  if (size > 730) {
    return format.format(Math.round(days / 365), "year");
  }
  return size > 45 ? format.format(Math.round(days / 30), "month") : format.format(days, "day");
}
