// What a person types when adding packages by hand, read into what the API takes (D1, C6). Pure functions, so they are tested
// without a screen. Every failure is a code the form turns into a message; nothing is guessed.
import { PrintedDateError, parsePrintedDate, type DateOrder, type PrintedDateErrorCode } from "@gramstock/shared/printed-date";
import { MAX_PACKAGES_PER_CALL } from "@gramstock/stock-contract/inputs";

export type FieldResult<T, E extends string> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: E };

/** A whole number of packages from 1 to the most one call adds. */
export function parseCount(text: string): FieldResult<number, "count_invalid"> {
  const trimmed = text.trim();
  if (!/^\d{1,3}$/u.test(trimmed)) {
    return { ok: false, error: "count_invalid" };
  }
  const count = Number(trimmed);
  return count >= 1 && count <= MAX_PACKAGES_PER_CALL ? { ok: true, value: count } : { ok: false, error: "count_invalid" };
}

/** An amount in g or ml above zero, with a comma or a point and at most three decimals (ERD section 9). */
export function parseAmount(text: string): FieldResult<number, "amount_invalid"> {
  const trimmed = text.trim();
  if (!/^\d{1,9}([.,]\d{1,3})?$/u.test(trimmed)) {
    return { ok: false, error: "amount_invalid" };
  }
  const amount = Number(trimmed.replace(",", "."));
  return amount > 0 ? { ok: true, value: amount } : { ok: false, error: "amount_invalid" };
}

/** A date as someone would type it from a package, in the household's order, for a box that starts with the date a package has. */
export function typedDate(date: string, order: DateOrder): string {
  const [year = "", month = "", day = ""] = date.split("-");
  const short = year.startsWith("20") ? year.slice(2) : year;
  return order === "dmy" ? `${day}-${month}-${short}` : `${month}-${day}-${short}`;
}

/** The date typed from a package, its day, month and year in the household's order, or null when the box is empty (the food's usual shelf life is then used, C1). */
export function parseDateText(text: string, order: DateOrder): FieldResult<string | null, PrintedDateErrorCode> {
  if (text.trim() === "") {
    return { ok: true, value: null };
  }
  try {
    return { ok: true, value: parsePrintedDate(text, order) };
  } catch (error) {
    if (error instanceof PrintedDateError) {
      return { ok: false, error: error.code };
    }
    throw error;
  }
}
