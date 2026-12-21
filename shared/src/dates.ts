// `LocalDate` (a calendar day, no time zone: a best-before date, a household's "today") and `Timestamp`
// (an instant in UTC: when something happened) are different types, so mixing them fails to compile
// (ERD section 11). A household's local date is built only from a Timestamp and the household's
// TimeZone (`localDateOf`), which is what stops off-by-one-day bugs around midnight.
import { z } from "zod";

/** What a date can go wrong with. Codes, not sentences. */
export type DateErrorCode = "invalid_date" | "date_out_of_range" | "invalid_time_zone";

export class DateError extends Error {
  readonly code: DateErrorCode;
  constructor(code: DateErrorCode) {
    super(code);
    this.name = "DateError";
    this.code = code;
  }
}

const MIN_YEAR = 1000;
const MAX_YEAR = 9999;
const MS_PER_DAY = 86_400_000;

/** A calendar date as `YYYY-MM-DD`, a real day of the Gregorian calendar, in years 1000 to 9999. */
export const LocalDate = z.iso
  .date()
  .refine((value) => {
    const year = Number(value.slice(0, 4));
    return year >= MIN_YEAR && year <= MAX_YEAR;
  }, "date_out_of_range")
  .brand<"LocalDate">();
export type LocalDate = z.infer<typeof LocalDate>;

/** An instant in UTC as `YYYY-MM-DDTHH:MM:SS.mmmZ`, always with milliseconds, so it sorts as text. */
export const Timestamp = z.iso.datetime({ precision: 3 }).brand<"Timestamp">();
export type Timestamp = z.infer<typeof Timestamp>;

function isTimeZoneName(name: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: name });
    return true;
  } catch {
    return false;
  }
}

/** An IANA time zone name, such as `Europe/London`. */
export const TimeZone = z
  .string()
  .refine(isTimeZoneName, "invalid_time_zone")
  .brand<"TimeZone">();
export type TimeZone = z.infer<typeof TimeZone>;

/** The instant `ms` milliseconds after the Unix epoch. */
export function timestampFromMillis(ms: number): Timestamp {
  const date = new Date(ms);
  if (Number.isNaN(date.getTime())) {
    throw new DateError("date_out_of_range");
  }
  return Timestamp.parse(date.toISOString());
}

/** Milliseconds since the Unix epoch. */
export function timestampToMillis(timestamp: Timestamp): number {
  return Date.parse(timestamp);
}

function pad(value: number, length: number): string {
  return String(value).padStart(length, "0");
}

/** The date `year-month-day` (month 1 to 12), or a DateError if there is no such day. */
export function localDate(year: number, month: number, day: number): LocalDate {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) {
    throw new DateError("invalid_date");
  }
  if (year < MIN_YEAR || year > MAX_YEAR) {
    throw new DateError("date_out_of_range");
  }
  const check = new Date(Date.UTC(year, month - 1, day));
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) {
    throw new DateError("invalid_date");
  }
  return LocalDate.parse(`${pad(year, 4)}-${pad(month, 2)}-${pad(day, 2)}`);
}

/** The last day of a month (month 1 to 12): what "03/2026" printed on a package means (C6). */
export function lastDayOfMonth(year: number, month: number): LocalDate {
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    throw new DateError("invalid_date");
  }
  // Day 0 of the next month is the last day of this one.
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return localDate(year, month, last);
}

/** The date `days` days after `date` (before it if negative). */
export function addDays(date: LocalDate, days: number): LocalDate {
  if (!Number.isInteger(days)) {
    throw new DateError("invalid_date");
  }
  const moved = new Date(Date.parse(`${date}T00:00:00.000Z`) + days * MS_PER_DAY);
  return localDate(moved.getUTCFullYear(), moved.getUTCMonth() + 1, moved.getUTCDate());
}

/** The number of days from `from` to `to`: positive if `to` is later, negative if earlier, 0 for the same day. */
export function daysBetween(from: LocalDate, to: LocalDate): number {
  return Math.round((Date.parse(`${to}T00:00:00.000Z`) - Date.parse(`${from}T00:00:00.000Z`)) / MS_PER_DAY);
}

/** Negative if `a` is before `b`, zero if the same day, positive if after. */
export function compareDates(a: LocalDate, b: LocalDate): number {
  if (a < b) {
    return -1;
  }
  return a > b ? 1 : 0;
}

/** The earlier of two dates (D5: opening takes the earlier of the current date and today + opened shelf life). */
export function earlierDate(a: LocalDate, b: LocalDate): LocalDate {
  return compareDates(a, b) <= 0 ? a : b;
}

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timeZone: TimeZone): Intl.DateTimeFormat {
  let formatter = formatters.get(timeZone);
  if (formatter === undefined) {
    // Gregorian calendar and Latin digits are fixed, whatever the machine's own locale.
    formatter = new Intl.DateTimeFormat("en-US-u-ca-gregory-nu-latn", {
      timeZone,
      year: "numeric",
      month: "numeric",
      day: "numeric",
    });
    formatters.set(timeZone, formatter);
  }
  return formatter;
}

/** The calendar date it is at `instant` in `timeZone`: "today" for a household is `localDateOf(now, its time zone)`. */
export function localDateOf(instant: Timestamp, timeZone: TimeZone): LocalDate {
  const parts = formatterFor(timeZone).formatToParts(timestampToMillis(instant));
  const read = (type: "year" | "month" | "day"): number => {
    const part = parts.find((candidate) => candidate.type === type);
    return Number(part?.value);
  };
  return localDate(read("year"), read("month"), read("day"));
}
