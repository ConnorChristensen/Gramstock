// Reading a date typed from a package (C6): digits in the household's chosen order, with or without
// separators. Typing "0326" or "150326" is much faster than picking a date, and most of the effort of
// stocking is typing printed dates. The order is a household setting (day, month, year or month, day,
// year), never taken from the locale: packages and the people reading them don't follow the language.
//
// What a text means:
//   - Month and year alone ("0326", "03/26", "03/2026") is the last day of that month, because that is
//     what such a date means on a package. Its order is month, then year, in both settings.
//   - Day, month and year ("150326", "15/03/26", "15.03.2026") is that day, with the fields in the
//     household's order.
//   - Without separators the length decides: 4 digits are month and year (2-digit year), 6 are day, month
//     and 2-digit year, 8 are day, month and 4-digit year. Month and a 4-digit year need a separator
//     ("03/2026"), because "032026" is a full date with a 2-digit year.
//   - A 2-digit year is 20yy: dates on packages are in this century.
//   - Anything else is refused with a code, never guessed at.
import { z } from "zod";
import type { LocalDate } from "./dates.ts";
import { DateError, lastDayOfMonth, localDate } from "./dates.ts";

/** What a typed date can go wrong with. Codes, not sentences. */
export type PrintedDateErrorCode = "not_a_date_text" | "wrong_length" | "invalid_date";

export class PrintedDateError extends Error {
  readonly code: PrintedDateErrorCode;
  constructor(code: PrintedDateErrorCode) {
    super(code);
    this.name = "PrintedDateError";
    this.code = code;
  }
}

type Field = "day" | "month" | "year";

/** The order the household types the fields of a full date: day, month, year (`dmy`, the default) or month, day, year (`mdy`). */
export const DateOrder = z.enum(["dmy", "mdy"]);
export type DateOrder = z.infer<typeof DateOrder>;

/** The fields of a date in an order; month and year alone are always month, then year. */
function fieldOrder(order: DateOrder, fields: "day-month-year" | "month-year"): Field[] {
  if (fields === "month-year") {
    return ["month", "year"];
  }
  return order === "dmy" ? ["day", "month", "year"] : ["month", "day", "year"];
}

/** A year typed as 2 or 4 digits; 2 digits are 20yy. */
function yearOf(digits: string): number {
  if (digits.length === 2) {
    return 2000 + Number(digits);
  }
  if (digits.length === 4) {
    return Number(digits);
  }
  throw new PrintedDateError("wrong_length");
}

function monthOrDayOf(digits: string): number {
  if (digits.length < 1 || digits.length > 2) {
    throw new PrintedDateError("wrong_length");
  }
  return Number(digits);
}

/** The groups of digits, in order, from text with digits and the separators `/ . -` or space. */
function groupsOf(text: string): string[] {
  const trimmed = text.trim();
  if (!/^[0-9]+(?:[/.\- ]+[0-9]+)*$/u.test(trimmed)) {
    throw new PrintedDateError("not_a_date_text");
  }
  return trimmed.split(/[/.\- ]+/u);
}

/**
 * The date typed in `text`, with the fields of a full date in `order`. Month and year alone give the last day
 * of that month. Throws a `PrintedDateError` for text that is not a date.
 */
export function parsePrintedDate(text: string, dateOrder: DateOrder): LocalDate {
  const groups = groupsOf(text);
  const [only] = groups;
  if (groups.length === 1 && only !== undefined) {
    // No separators: the length says which fields were typed and how wide the year is.
    if (only.length !== 4 && only.length !== 6 && only.length !== 8) {
      throw new PrintedDateError("wrong_length");
    }
    const order = fieldOrder(dateOrder, only.length === 4 ? "month-year" : "day-month-year");
    const yearWidth = only.length === 8 ? 4 : 2;
    let start = 0;
    const pieces = order.map((field) => {
      const width = field === "year" ? yearWidth : 2;
      const piece = only.slice(start, start + width);
      start += width;
      return piece;
    });
    return build(order, pieces);
  }
  if (groups.length === 2 || groups.length === 3) {
    return build(fieldOrder(dateOrder, groups.length === 3 ? "day-month-year" : "month-year"), groups);
  }
  throw new PrintedDateError("wrong_length");
}

function build(order: readonly Field[], pieces: readonly string[]): LocalDate {
  const values = new Map<Field, string>();
  order.forEach((field, index) => {
    values.set(field, pieces[index] ?? "");
  });
  try {
    const year = yearOf(values.get("year") ?? "");
    const month = monthOrDayOf(values.get("month") ?? "");
    const day = values.get("day");
    return day === undefined ? lastDayOfMonth(year, month) : localDate(year, month, monthOrDayOf(day));
  } catch (error) {
    if (error instanceof DateError) {
      throw new PrintedDateError("invalid_date");
    }
    throw error;
  }
}
