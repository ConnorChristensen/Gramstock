// Tests of typing a printed date (C6): digits in the household's order, month and year alone meaning the
// last day of the month, and refusals with a code for anything that is not a date.
import { expect, test } from "bun:test";
import { LocalDate } from "../src/dates.ts";
import { parsePrintedDate, PrintedDateError, type DateOrder } from "../src/printed-date.ts";

const NL: DateOrder = "dmy";
const DE: DateOrder = "dmy";
const US: DateOrder = "mdy";

function read(text: string, order: DateOrder): string {
  return parsePrintedDate(text, order);
}

function codeOf(text: string, order: DateOrder): string | undefined {
  try {
    parsePrintedDate(text, order);
  } catch (error) {
    return error instanceof PrintedDateError ? error.code : "other error";
  }
  return undefined;
}

test("C6: 4 digits are month and year, and mean the last day of that month, in either order", () => {
  expect(read("0326", NL)).toBe(LocalDate.parse("2026-03-31"));
  expect(read("0326", US)).toBe(LocalDate.parse("2026-03-31"));
  expect(read("0426", DE)).toBe(LocalDate.parse("2026-04-30"));
});

test("C6: month and year with a separator: 03/2026 is the last day of March 2026", () => {
  for (const text of ["03/2026", "03.2026", "03-2026", "3/2026", "03 2026", "03/26"]) {
    expect(read(text, NL)).toBe(LocalDate.parse("2026-03-31"));
  }
});

test("C6: the last day of February follows the leap year", () => {
  expect(read("0224", NL)).toBe(LocalDate.parse("2024-02-29"));
  expect(read("0225", NL)).toBe(LocalDate.parse("2025-02-28"));
  expect(read("02/2100", NL)).toBe(LocalDate.parse("2100-02-28"));
});

test("C6: 6 digits are day, month and a 2-digit year in the household's order", () => {
  expect(read("150326", NL)).toBe(LocalDate.parse("2026-03-15")); // day month year
  expect(read("031526", US)).toBe(LocalDate.parse("2026-03-15")); // month day year
});

test("C6: 8 digits are day, month and a 4-digit year; separators work like none", () => {
  expect(read("15032026", NL)).toBe(LocalDate.parse("2026-03-15"));
  expect(read("03152026", US)).toBe(LocalDate.parse("2026-03-15"));
  expect(read("15/03/26", NL)).toBe(LocalDate.parse("2026-03-15"));
  expect(read("15.03.2026", DE)).toBe(LocalDate.parse("2026-03-15"));
  expect(read(" 15-3-2026 ", NL)).toBe(LocalDate.parse("2026-03-15"));
});

test("C6: the same digits mean different days in the two orders", () => {
  expect(read("040526", NL)).toBe(LocalDate.parse("2026-05-04"));
  expect(read("040526", US)).toBe(LocalDate.parse("2026-04-05"));
});

test("a date that does not exist is refused: month 13, day 32, 30 February", () => {
  expect(codeOf("1326", NL)).toBe("invalid_date");
  expect(codeOf("320326", NL)).toBe("invalid_date");
  expect(codeOf("300226", NL)).toBe("invalid_date");
  expect(codeOf("00/2026", NL)).toBe("invalid_date");
  expect(codeOf("15/03/0999", NL)).toBe("invalid_date");
});

test("a length that fits no form is refused, never padded or guessed", () => {
  for (const text of ["", "3", "032", "03261", "0326150", "123456789"]) {
    expect(codeOf(text, NL)).toBe(text === "" ? "not_a_date_text" : "wrong_length");
  }
  expect(codeOf("1/2/3/4", NL)).toBe("wrong_length");
  expect(codeOf("123/03/2026", NL)).toBe("wrong_length");
});

test("text that is not digits and separators is refused", () => {
  for (const text of ["abcd", "03/2o26", "03//", "-0326", "03,2026", "١٥٠٣٢٦"]) {
    expect(codeOf(text, NL)).toBe("not_a_date_text");
  }
});
