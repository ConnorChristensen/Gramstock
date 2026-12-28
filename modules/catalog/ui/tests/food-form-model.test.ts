// What is typed into the food form, read into values: every failure is a code, nothing is guessed.
import { expect, test } from "bun:test";
import { emptyForm, parseSize, readForm, type FormState } from "../src/food-form-model.ts";
import { badLengths, emptyValues, hasNoLength, readValues } from "../src/shelf-life-model.ts";

const valid: FormState = { ...emptyForm("product"), name: "  Test Milk 1 L ", measure: "ml", packageSize: "1000" };

function errorsOf(state: FormState): Record<string, string> {
  const result = readForm(state);
  return result.ok ? {} : { ...result.errors };
}

test("a size takes a comma or a point, at most three decimals, and must be above zero", () => {
  expect(parseSize("1,5")).toEqual({ ok: true, value: 1.5 });
  expect(parseSize(" 250 ")).toEqual({ ok: true, value: 250 });
  expect(parseSize("")).toEqual({ ok: true, value: null });
  for (const bad of ["0", "-3", "1.2345", "abc", "1,000,5", "1e3"]) {
    expect(parseSize(bad)).toEqual({ ok: false, error: "size_invalid" });
  }
});

test("a product is read with its name trimmed and its size as a number", () => {
  const result = readForm(valid);
  expect(result.ok && result.value).toMatchObject({ name: "Test Milk 1 L", brand: null, packageSize: 1000, barcode: null, notStocked: false });
});

test("a packaged product needs a name and a size", () => {
  expect(errorsOf({ ...valid, name: "   ", packageSize: "" })).toEqual({ name: "name_required", size: "size_required" });
  expect(errorsOf({ ...valid, name: "x".repeat(201) })).toEqual({ name: "name_too_long" });
  expect(errorsOf({ ...valid, brand: "x".repeat(201) })).toEqual({ brand: "brand_too_long" });
});

test("a loose product and a category need no size, and a loose product's brand is dropped", () => {
  const loose = readForm({ ...valid, loose: true, packageSize: "", brand: "Test Brand" });
  expect(loose.ok && loose.value).toMatchObject({ brand: null, packageSize: null });
  const category = readForm({ ...emptyForm("category"), name: "Test Dairy" });
  expect(category.ok && category.value).toMatchObject({ name: "Test Dairy", packageSize: null, barcode: null });
});

test("a barcode loses its spaces and is 8 to 14 digits", () => {
  const result = readForm({ ...valid, barcode: " 4 000000 000001 " });
  expect(result.ok && result.value.barcode).toBe("4000000000001");
  for (const barcode of ["1234567", "123456789012345", "4000000a"]) {
    expect(errorsOf({ ...valid, barcode })).toEqual({ barcode: "barcode_invalid" });
  }
});

test("a loose product can have a barcode (B4), and the package size is asked of a packaged one only", () => {
  const loose = readForm({ ...valid, loose: true, packageSize: "", barcode: "40000001" });
  expect(loose.ok && loose.value).toMatchObject({ packageSize: null, barcode: "40000001" });
  expect(errorsOf({ ...valid, packageSize: "", barcode: "40000001" })).toEqual({ size: "size_required" });
});

test("a product's pick is read from the choice made: asking, a shelf life, or its own values", () => {
  const pickOfForm = (shelf: Partial<FormState["shelf"]>) => {
    const result = readForm({ ...valid, shelf: { ...valid.shelf, ...shelf } });
    return result.ok ? result.value.shelf : result.errors;
  };
  expect(pickOfForm({})).toEqual({ kind: "ask", date_type: "best_before" });
  expect(pickOfForm({ mode: "type" })).toEqual({ shelf: "shelf_invalid" });
  const own = { ...emptyValues(), texts: { sealed: "6", opened: "3", frozen: "", thawed: "" } };
  expect(pickOfForm({ mode: "own", own })).toMatchObject({ kind: "own", values: { sealed: { amount: 6, unit: "month" }, opened: { amount: 3, unit: "day" }, frozen: null } });
});

test("a length is a whole number above 0, up to a hundred years, and one that expires has at least one", () => {
  const own = (sealed: string, unit: "day" | "year" = "day") => ({ ...emptyValues(), texts: { ...emptyValues().texts, sealed }, units: { ...emptyValues().units, sealed: unit } });
  for (const bad of ["0", "1.5", "-1", "x", "36501"]) {
    expect(badLengths(own(bad))).toEqual(["sealed"]);
  }
  expect(badLengths(own("101", "year"))).toEqual(["sealed"]);
  expect(readValues(own("100", "year"))).not.toBeNull();
  expect(hasNoLength(emptyValues())).toBe(true);
  expect(readValues({ ...emptyValues(), kind: "none" })).toMatchObject({ date_type: "none", sealed: null });
});

test("a category has no pick", () => {
  const result = readForm({ ...emptyForm("category"), name: "Test Dairy" });
  expect(result.ok && result.value.shelf).toBeNull();
});
