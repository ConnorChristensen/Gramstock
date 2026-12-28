// What is typed into the food form, read into values: every failure is a code, nothing is guessed.
import { expect, test } from "bun:test";
import { emptyForm, hasShelfLife, parseDays, parseSize, readForm, type FormState } from "../src/food-form-model.ts";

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

test("shelf-life days are whole numbers up to a hundred years, and empty is unset", () => {
  expect(parseDays("")).toEqual({ ok: true, value: null });
  expect(parseDays("0")).toEqual({ ok: true, value: 0 });
  expect(parseDays("36500")).toEqual({ ok: true, value: 36500 });
  for (const bad of ["36501", "1.5", "-1", "x"]) {
    expect(parseDays(bad)).toEqual({ ok: false, error: "days_invalid" });
  }
});

test("months count as 30 days and years as 365, and the result may not pass 100 years", () => {
  expect(parseDays("6", "months")).toEqual({ ok: true, value: 180 });
  expect(parseDays("2", "years")).toEqual({ ok: true, value: 730 });
  expect(parseDays("100", "years")).toEqual({ ok: true, value: 36500 });
  expect(parseDays("101", "years")).toEqual({ ok: false, error: "days_invalid" });
  expect(parseDays("1217", "months")).toEqual({ ok: false, error: "days_invalid" });
  expect(parseDays("", "years")).toEqual({ ok: true, value: null });
});

test("a form reads each shelf life in its own unit and always yields days", () => {
  const result = readForm({ ...valid, sealedDays: "1", openedDays: "3", frozenDays: "2", thawedDays: "5", units: { sealed: "years", opened: "months", frozen: "days", thawed: "days" } });
  expect(result.ok && result.value.shelfLife).toMatchObject({ sealed_days: 365, opened_days: 90, frozen_days: 2, thawed_days: 5 });
  expect(errorsOf({ ...valid, sealedDays: "200", units: { ...valid.units, sealed: "years" } })).toEqual({ sealed: "days_invalid" });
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

test("shelf life is read per setting, and a food with none set has no row to write", () => {
  const none = readForm({ ...valid, dateType: "" });
  expect(none.ok && hasShelfLife(none.value.shelfLife)).toBe(false);
  const set = readForm({ ...valid, dateType: "use_by", sealedDays: "7", usuallyFrozen: "no" });
  expect(set.ok && set.value.shelfLife).toEqual({ date_type: "use_by", sealed_days: 7, opened_days: null, frozen_days: null, thawed_days: null, usually_frozen: false });
  expect(set.ok && hasShelfLife(set.value.shelfLife)).toBe(true);
  expect(errorsOf({ ...valid, sealedDays: "x", thawedDays: "99999" })).toEqual({ sealed: "days_invalid", thawed: "days_invalid" });
});
