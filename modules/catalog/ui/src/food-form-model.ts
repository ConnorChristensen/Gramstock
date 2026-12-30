// What a person types into the food form (B17), read into what the APIs take. Pure functions, so they are tested without a screen.
// Every failure is a code the form turns into a message; nothing is guessed or clamped.
import { MAX_DENSITY } from "@gramstock/shared/amounts/density";
import type { Measure } from "@gramstock/shared/amounts/shared";
import { pickDraftOf, pickOf, type Pick, type PickDraft } from "./shelf-life-model.ts";

export type Kind = "product" | "category";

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
  /** B3: the one barcode the form shows. A product can have more (`food-save.ts`). */
  readonly barcode: string;
  /** C2: a product's only. */
  readonly shelf: PickDraft;
  readonly notStocked: boolean;
  /** B9: a category's minimum in stock; "" for none. */
  readonly minimum: string;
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
    barcode: "",
    shelf: pickDraftOf(null),
    notStocked: false,
    minimum: "",
  };
}

/** The longest a name or brand may be (the catalog's limit, B ERD). */
export const MAX_NAME = 200;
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

export type FormErrorCode =
  | "name_required"
  | "name_too_long"
  | "brand_too_long"
  | "size_invalid"
  | "size_required"
  | "density_invalid"
  | "minimum_invalid"
  | "minimum_not_stocked"
  | "barcode_invalid"
  | "shelf_invalid"
  | "slot_empty";

/** The problems found, by field: `name`, `brand`, `size`, `density`, `barcode`, `shelf` and `minimum`. */
export type FormErrors = Readonly<Record<string, FormErrorCode>>;

/** The form read into values. */
export interface ParsedForm {
  readonly name: string;
  readonly brand: string | null;
  readonly packageSize: number | null;
  readonly density: number | null;
  readonly barcode: string | null;
  /** Null for a category, which has none. */
  readonly shelf: Pick | null;
  readonly notStocked: boolean;
  /** B9: null for no minimum, and for a product, which has none. */
  readonly minimum: number | null;
}

/** A name or brand as the catalog stores it: NFC, surrounding spaces removed. */
export function cleanText(text: string): string {
  return text.normalize("NFC").trim();
}

/** A barcode as typed, without the spaces it is printed with. */
export function barcodeDigits(text: string): string {
  return text.replace(/\s/gu, "");
}

/** B3: a barcode that can be saved is 8 to 14 digits. */
export function isSavableBarcode(digits: string): boolean {
  return /^\d{8,14}$/u.test(digits);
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
  const density = parseDensity(state.density);
  if (!density.ok) {
    errors["density"] = density.error;
  }

  const barcode = isProduct ? barcodeDigits(state.barcode) : "";
  if (barcode !== "" && !isSavableBarcode(barcode)) {
    errors["barcode"] = "barcode_invalid";
  }

  // Stock cannot add a package with no size, so a packaged product has one (B3).
  let packageSize: number | null = null;
  if (packaged) {
    const size = parseSize(state.packageSize);
    if (!size.ok) {
      errors["size"] = size.error;
    } else if (size.value === null) {
      errors["size"] = "size_required";
    } else {
      packageSize = size.value;
    }
  }

  const shelf = isProduct ? pickOf(state.shelf) : null;
  if (isProduct && shelf === null) {
    errors["shelf"] = "shelf_invalid";
  }

  // B9a: a food that is never stocked can't be kept stocked.
  const minimum = parseSize(isProduct ? "" : state.minimum);
  if (!minimum.ok) {
    errors["minimum"] = "minimum_invalid";
  } else if (minimum.value !== null && state.notStocked) {
    errors["minimum"] = "minimum_not_stocked";
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }
  return {
    ok: true,
    value: { name, brand: brand === "" ? null : brand, packageSize, density: density.ok ? density.value : null, barcode: barcode === "" ? null : barcode, shelf, notStocked: state.notStocked, minimum: minimum.ok ? minimum.value : null },
  };
}

/** A number as it is typed back into a box: no thousands separators, the locale's decimal mark. */
export function numberText(value: number | null, locale: string): string {
  return value === null ? "" : new Intl.NumberFormat(locale, { useGrouping: false, maximumFractionDigits: 3 }).format(value);
}
