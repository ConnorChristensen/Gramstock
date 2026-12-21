// Tests of LocalDate, Timestamp and TimeZone: real calendar days only, date arithmetic, and the
// household's "today" at the edges of the day (midnight, half-hour zones, daylight saving).
import { expect, test } from "bun:test";
import { addDays, compareDates, daysBetween, DateError, earlierDate, lastDayOfMonth, localDate, LocalDate, localDateOf, Timestamp, timestampFromMillis, timestampToMillis, TimeZone } from "../src/dates.ts";

const zone = (name: string): TimeZone => TimeZone.parse(name);
const at = (iso: string): Timestamp => Timestamp.parse(iso);
const day = (iso: string): LocalDate => LocalDate.parse(iso);

function codeOf(run: () => unknown): string | undefined {
  try {
    run();
  } catch (error) {
    return error instanceof DateError ? error.code : "other error";
  }
  return undefined;
}

test("a LocalDate is a real calendar day", () => {
  expect(LocalDate.safeParse("2026-03-15").success).toBe(true);
  expect(LocalDate.safeParse("2024-02-29").success).toBe(true);
  expect(LocalDate.safeParse("2026-02-29").success).toBe(false);
  expect(LocalDate.safeParse("2026-13-01").success).toBe(false);
  expect(LocalDate.safeParse("2026-02-30").success).toBe(false);
  expect(LocalDate.safeParse("15/03/2026").success).toBe(false);
  expect(LocalDate.safeParse("2026-03-15T00:00:00.000Z").success).toBe(false);
});

test("a LocalDate outside years 1000 to 9999 is refused", () => {
  expect(LocalDate.safeParse("0999-12-31").success).toBe(false);
  expect(LocalDate.safeParse("1000-01-01").success).toBe(true);
});

test("a Timestamp is a UTC instant with milliseconds", () => {
  expect(Timestamp.safeParse("2026-12-20T10:00:00.000Z").success).toBe(true);
  expect(Timestamp.safeParse("2026-12-20T10:00:00Z").success).toBe(false);
  expect(Timestamp.safeParse("2026-12-20T10:00:00.000+01:00").success).toBe(false);
  expect(Timestamp.safeParse("2026-12-20").success).toBe(false);
});

test("a Timestamp converts to milliseconds and back", () => {
  const instant = at("2026-12-20T10:15:30.250Z");
  expect(timestampFromMillis(timestampToMillis(instant))).toBe(instant);
  expect(timestampFromMillis(0)).toBe(at("1970-01-01T00:00:00.000Z"));
  expect(codeOf(() => timestampFromMillis(Number.NaN))).toBe("date_out_of_range");
});

/** Type-only checks: the compiler type-checks the callback, but it never runs. */
function compileOnly(_check: () => void): void {}

test("a LocalDate can't be used as a Timestamp, nor the other way round", () => {
  compileOnly(() => {
    // @ts-expect-error a LocalDate is not a Timestamp: this line must fail to compile
    timestampToMillis(day("2026-12-20"));
    // @ts-expect-error a Timestamp is not a LocalDate: this line must fail to compile
    addDays(at("2026-12-20T10:00:00.000Z"), 1);
  });
});

test("TimeZone accepts IANA names and refuses the rest", () => {
  expect(TimeZone.safeParse("Europe/London").success).toBe(true);
  expect(TimeZone.safeParse("Asia/Kolkata").success).toBe(true);
  expect(TimeZone.safeParse("UTC").success).toBe(true);
  expect(TimeZone.safeParse("Mars/Olympus").success).toBe(false);
  expect(TimeZone.safeParse("").success).toBe(false);
});

test("localDate refuses days that don't exist, with a code", () => {
  expect(localDate(2026, 3, 15)).toBe(day("2026-03-15"));
  expect(codeOf(() => localDate(2026, 2, 30))).toBe("invalid_date");
  expect(codeOf(() => localDate(2026, 13, 1))).toBe("invalid_date");
  expect(codeOf(() => localDate(2026, 0, 1))).toBe("invalid_date");
  expect(codeOf(() => localDate(2026, 1.5, 1))).toBe("invalid_date");
  expect(codeOf(() => localDate(99, 1, 1))).toBe("date_out_of_range");
});

test("the last day of a month, for a date printed as month and year (C6)", () => {
  expect(lastDayOfMonth(2026, 3)).toBe(day("2026-03-31"));
  expect(lastDayOfMonth(2026, 4)).toBe(day("2026-04-30"));
  expect(lastDayOfMonth(2026, 2)).toBe(day("2026-02-28"));
  expect(lastDayOfMonth(2028, 2)).toBe(day("2028-02-29"));
  expect(lastDayOfMonth(2026, 12)).toBe(day("2026-12-31"));
  expect(codeOf(() => lastDayOfMonth(2026, 13))).toBe("invalid_date");
});

test("addDays crosses month, year and leap-day boundaries", () => {
  expect(addDays(day("2026-12-20"), 0)).toBe(day("2026-12-20"));
  expect(addDays(day("2026-12-20"), 12)).toBe(day("2027-01-01"));
  expect(addDays(day("2026-03-01"), -1)).toBe(day("2026-02-28"));
  expect(addDays(day("2028-02-28"), 1)).toBe(day("2028-02-29"));
  expect(addDays(day("2028-02-28"), 2)).toBe(day("2028-03-01"));
  expect(addDays(day("2026-01-01"), 365)).toBe(day("2027-01-01"));
});

test("addDays refuses fractions and running off the supported years", () => {
  expect(codeOf(() => addDays(day("2026-12-20"), 0.5))).toBe("invalid_date");
  expect(codeOf(() => addDays(day("9999-12-31"), 1))).toBe("date_out_of_range");
});

test("dates compare and the earlier one is picked (D5)", () => {
  expect(compareDates(day("2026-03-14"), day("2026-03-15"))).toBe(-1);
  expect(compareDates(day("2026-03-15"), day("2026-03-15"))).toBe(0);
  expect(compareDates(day("2026-04-01"), day("2026-03-15"))).toBe(1);
  expect(earlierDate(day("2026-05-01"), day("2026-03-15"))).toBe(day("2026-03-15"));
  expect(earlierDate(day("2026-03-15"), day("2026-05-01"))).toBe(day("2026-03-15"));
});

test("the same instant is a different day in different time zones", () => {
  const instant = at("2026-12-20T23:30:00.000Z");
  expect(localDateOf(instant, zone("UTC"))).toBe(day("2026-12-20"));
  expect(localDateOf(instant, zone("America/Los_Angeles"))).toBe(day("2026-12-20"));
  expect(localDateOf(instant, zone("Pacific/Auckland"))).toBe(day("2026-12-21"));
});

test("the day ends exactly at local midnight", () => {
  const amsterdam = zone("Europe/Amsterdam"); // UTC+1 in December
  expect(localDateOf(at("2026-12-20T22:59:59.999Z"), amsterdam)).toBe(day("2026-12-20"));
  expect(localDateOf(at("2026-12-20T23:00:00.000Z"), amsterdam)).toBe(day("2026-12-21"));
});

test("a half-hour time zone changes day at its own midnight", () => {
  const india = zone("Asia/Kolkata"); // UTC+5:30
  expect(localDateOf(at("2026-12-20T18:29:59.999Z"), india)).toBe(day("2026-12-20"));
  expect(localDateOf(at("2026-12-20T18:30:00.000Z"), india)).toBe(day("2026-12-21"));
});

test("daylight saving moves the local midnight", () => {
  const amsterdam = zone("Europe/Amsterdam"); // UTC+2 in summer
  expect(localDateOf(at("2026-07-14T21:59:59.999Z"), amsterdam)).toBe(day("2026-07-14"));
  expect(localDateOf(at("2026-07-14T22:00:00.000Z"), amsterdam)).toBe(day("2026-07-15"));
  // The clocks go forward on 2026-03-29: the day still has one date throughout.
  expect(localDateOf(at("2026-03-28T23:00:00.000Z"), amsterdam)).toBe(day("2026-03-29"));
  expect(localDateOf(at("2026-03-29T21:59:59.999Z"), amsterdam)).toBe(day("2026-03-29"));
  expect(localDateOf(at("2026-03-29T22:00:00.000Z"), amsterdam)).toBe(day("2026-03-30"));
});

test("daysBetween counts whole days, across months, leap days and years, and is negative backwards", () => {
  expect(daysBetween(day("2026-03-01"), day("2026-03-01"))).toBe(0);
  expect(daysBetween(day("2026-03-01"), day("2026-03-02"))).toBe(1);
  expect(daysBetween(day("2026-03-02"), day("2026-03-01"))).toBe(-1);
  expect(daysBetween(day("2024-02-28"), day("2024-03-01"))).toBe(2); // leap year
  expect(daysBetween(day("2025-02-28"), day("2025-03-01"))).toBe(1);
  expect(daysBetween(day("2025-12-31"), day("2026-12-31"))).toBe(365);
  expect(daysBetween(day("2026-03-01"), addDays(day("2026-03-01"), 1000))).toBe(1000);
});
