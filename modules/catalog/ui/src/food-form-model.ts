// What a person types into the food form (B17), read into what the APIs take. Pure functions, so they are tested without a screen.
// Every failure is a code the form turns into a message; nothing is guessed or clamped.
import { MAX_DENSITY } from "@gramstock/shared/amounts/density";
import type { Measure } from "@gramstock/shared/amounts/shared";
import type { DateType } from "@gramstock/stock-contract/records";

export type Kind = "product" | "category";

/** The four shelf lives of a food that are typed as a number of days, months or years. */
export type ShelfField = "sealed" | "opened" | "frozen" | "thawed";
export type ShelfUnit = "days" | "months" | "years";
export const SHELF_UNITS: readonly ShelfUnit[] = ["days", "months", "years"];
/** A month is counted as 30 days and a year as 365: the form works out the days, and shows them, before anything is sent. */
export const DAYS_PER_UNIT: Readonly<Record<ShelfUnit, number>> = { days: 1, months: 30, years: 365 };

/** One barcode row as typed. `key` is the row's identity on screen, not part of the data. */
export interface BarcodeRow {
  readonly key: string;
  readonly code: string;
  readonly perScan: string;
  /** B3: g or ml per package; "" means the product's package size. */
  readonly amount: string;
}

/** The text of every field, exactly as typed. */
export interface FormState {
  readonly kind: Kind;
  readonly name: string;
  readonly measure: Measure;
  readonly loose: boolean;
  readonly brand: string;
  readonly packageSize: string;
  /** B8: g per ml; "" leaves it unset, so the food inherits it from its categories (B6). */
  readonly density: string;
  readonly barcodes: readonly BarcodeRow[];
  /** "" leaves it unset, so the food inherits it from its categories (B6). */
  readonly dateType: DateType | "";
  readonly sealedDays: string;
  readonly openedDays: string;
  readonly frozenDays: string;
  readonly thawedDays: string;
  /** What each shelf-life box is counted in. Only a convenience of the form: what is sent is always days. */
  readonly units: Readonly<Record<ShelfField, ShelfUnit>>;
  readonly usuallyFrozen: "" | "yes" | "no";
  readonly notStocked: boolean;
}

export function emptyForm(kind: Kind): FormState {
  return {
    kind,
    name: "",
    measure: "g",
    loose: false,
    brand: "",
    packageSize: "",
    density: "",
    barcodes: [],
    // A new product starts as best before; a category sets nothing for the foods inside it until someone does.
    dateType: kind === "product" ? "best_before" : "",
    sealedDays: "",
    openedDays: "",
    frozenDays: "",
    thawedDays: "",
    units: { sealed: "days", opened: "days", frozen: "days", thawed: "days" },
    usuallyFrozen: "",
    notStocked: false,
  };
}

/** The longest a name, brand or barcode may be (the catalog's limits, B ERD). */
export const MAX_NAME = 200;
export const MAX_BARCODE = 64;
/** The longest shelf life the stock contract takes: 100 years in days. */
export const MAX_DAYS = 36_500;

export type FieldResult<T, E extends string> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: E };

/** A package size in g or ml above zero, with a comma or a point and at most three decimals (ERD section 9); empty is "none". */
export function parseSize(text: string): FieldResult<number | null, "size_invalid"> {
  const trimmed = text.trim();
  if (trimmed === "") {
    return { ok: true, value: null };
  }
  if (!/^\d{1,9}([.,]\d{1,3})?$/u.test(trimmed)) {
    return { ok: false, error: "size_invalid" };
  }
  const size = Number(trimmed.replace(",", "."));
  return size > 0 ? { ok: true, value: size } : { ok: false, error: "size_invalid" };
}

/** A density in g per ml above zero and at most `MAX_DENSITY`, with at most three decimals; empty is "unset". */
export function parseDensity(text: string): FieldResult<number | null, "density_invalid"> {
  const size = parseSize(text);
  return size.ok && (size.value === null || size.value <= MAX_DENSITY) ? size : { ok: false, error: "density_invalid" };
}

/** A shelf life typed as a whole number of days, months or years, read into whole days from 0 to 100 years; empty is "unset". */
export function parseDays(text: string, unit: ShelfUnit = "days"): FieldResult<number | null, "days_invalid"> {
  const trimmed = text.trim();
  if (trimmed === "") {
    return { ok: true, value: null };
  }
  if (!/^\d{1,5}$/u.test(trimmed)) {
    return { ok: false, error: "days_invalid" };
  }
  const days = Number(trimmed) * DAYS_PER_UNIT[unit];
  return days <= MAX_DAYS ? { ok: true, value: days } : { ok: false, error: "days_invalid" };
}

/** How many packages one scan adds: a whole number of 1 or more; empty means 1. */
export function parsePerScan(text: string): FieldResult<number, "per_scan_invalid"> {
  const trimmed = text.trim();
  if (trimmed === "") {
    return { ok: true, value: 1 };
  }
  if (!/^\d{1,4}$/u.test(trimmed)) {
    return { ok: false, error: "per_scan_invalid" };
  }
  const count = Number(trimmed);
  return count >= 1 ? { ok: true, value: count } : { ok: false, error: "per_scan_invalid" };
}

export type FormErrorCode =
  | "name_required"
  | "name_too_long"
  | "brand_too_long"
  | "size_invalid"
  | "size_required"
  | "density_invalid"
  | "barcode_invalid"
  | "barcode_repeated"
  | "per_scan_invalid"
  | "amount_invalid"
  | "days_invalid"
  | "slot_empty";

/** The problems found, by field: `name`, `brand`, `size`, `density`, `sealed`, `opened`, `frozen`, `thawed`, and `barcode:<key>`, `per_scan:<key>` or `amount:<key>` for a barcode row. */
export type FormErrors = Readonly<Record<string, FormErrorCode>>;

export interface ShelfLifeValues {
  readonly date_type: DateType | null;
  readonly sealed_days: number | null;
  readonly opened_days: number | null;
  readonly frozen_days: number | null;
  readonly thawed_days: number | null;
  readonly usually_frozen: boolean | null;
}

/** The form read into values. */
export interface ParsedForm {
  readonly name: string;
  readonly brand: string | null;
  readonly packageSize: number | null;
  readonly density: number | null;
  readonly barcodes: readonly { readonly code: string; readonly perScan: number; readonly amount: number | null }[];
  readonly shelfLife: ShelfLifeValues;
  readonly notStocked: boolean;
}

/** True when any shelf-life field is set: only then is there a row to write (an unset food inherits, B6). */
export function hasShelfLife(values: ShelfLifeValues): boolean {
  return Object.values(values).some((value) => value !== null);
}

/** A name or brand as the catalog stores it: NFC, surrounding spaces removed. */
export function cleanText(text: string): string {
  return text.normalize("NFC").trim();
}

export function readForm(state: FormState): { readonly ok: true; readonly value: ParsedForm } | { readonly ok: false; readonly errors: FormErrors } {
  const errors: Record<string, FormErrorCode> = {};
  const name = cleanText(state.name);
  if (name === "") {
    errors["name"] = "name_required";
  } else if (name.length > MAX_NAME) {
    errors["name"] = "name_too_long";
  }

  const isProduct = state.kind === "product";
  // A loose product has no brand and no package size (B4); a category has neither.
  const packaged = isProduct && !state.loose;
  const brand = packaged ? cleanText(state.brand) : "";
  if (brand.length > MAX_NAME) {
    errors["brand"] = "brand_too_long";
  }
  let packageSize: number | null = null;
  if (packaged) {
    const size = parseSize(state.packageSize);
    if (!size.ok) {
      errors["size"] = size.error;
    } else if (size.value === null) {
      // Stock cannot add a package of a product with no size, so the form asks for it here.
      errors["size"] = "size_required";
    } else {
      packageSize = size.value;
    }
  }

  const density = parseDensity(state.density);
  if (!density.ok) {
    errors["density"] = density.error;
  }

  const barcodes: { code: string; perScan: number; amount: number | null }[] = [];
  if (isProduct) {
    const seen = new Set<string>();
    for (const row of state.barcodes) {
      const code = row.code.trim();
      if (!/^\S{1,64}$/u.test(code)) {
        errors[`barcode:${row.key}`] = "barcode_invalid";
        continue;
      }
      if (seen.has(code)) {
        errors[`barcode:${row.key}`] = "barcode_repeated";
        continue;
      }
      seen.add(code);
      // A loose product's scan asks for an amount, so how many packages a scan adds means nothing (B4).
      const perScan = state.loose ? { ok: true, value: 1 } as const : parsePerScan(row.perScan);
      if (!perScan.ok) {
        errors[`per_scan:${row.key}`] = perScan.error;
        continue;
      }
      const amount = parseSize(row.amount);
      if (!amount.ok) {
        errors[`amount:${row.key}`] = "amount_invalid";
        continue;
      }
      barcodes.push({ code, perScan: perScan.value, amount: amount.value });
    }
  }

  const days = (field: ShelfField, text: string): number | null => {
    const result = parseDays(text, state.units[field]);
    if (!result.ok) {
      errors[field] = result.error;
      return null;
    }
    return result.value;
  };
  const shelfLife: ShelfLifeValues = {
    date_type: state.dateType === "" ? null : state.dateType,
    sealed_days: days("sealed", state.sealedDays),
    opened_days: days("opened", state.openedDays),
    frozen_days: days("frozen", state.frozenDays),
    thawed_days: days("thawed", state.thawedDays),
    usually_frozen: state.usuallyFrozen === "" ? null : state.usuallyFrozen === "yes",
  };

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }
  return {
    ok: true,
    value: { name, brand: brand === "" ? null : brand, packageSize, density: density.ok ? density.value : null, barcodes, shelfLife, notStocked: state.notStocked },
  };
}

/** A number as it is typed back into a box: no thousands separators, the locale's decimal mark. */
export function numberText(value: number | null, locale: string): string {
  return value === null ? "" : new Intl.NumberFormat(locale, { useGrouping: false, maximumFractionDigits: 3 }).format(value);
}
