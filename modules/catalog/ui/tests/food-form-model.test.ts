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
  expect(result.ok && result.value).toMatchObject({ name: "Test Milk 1 L", brand: null, packageSize: 1000, barcodes: [], notStocked: false });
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
  expect(category.ok && category.value).toMatchObject({ name: "Test Dairy", packageSize: null, barcodes: [] });
});

test("barcodes are trimmed, kept apart and each have an amount", () => {
  const row = (key: string, code: string, amount = "100") => ({ key, code, amount });
  const result = readForm({ ...valid, barcodes: [row("a", " 4000 "), row("b", "4001", "450,5")] });
  expect(result.ok && result.value.barcodes).toEqual([{ code: "4000", amount: 100 }, { code: "4001", amount: 450.5 }]);
  expect(errorsOf({ ...valid, barcodes: [row("a", "40 00"), row("b", ""), row("c", "x".repeat(65))] })).toEqual({ "barcode:a": "barcode_invalid", "barcode:b": "barcode_invalid", "barcode:c": "barcode_invalid" });
  expect(errorsOf({ ...valid, barcodes: [row("a", "4000"), row("b", "4000")] })).toEqual({ "barcode:b": "barcode_repeated" });
  expect(errorsOf({ ...valid, barcodes: [row("a", "4000", ""), row("b", "4001", "0")] })).toEqual({ "amount:a": "amount_invalid", "amount:b": "amount_invalid" });
});

test("with barcodes the package size comes from their amounts, keeping the one it had while a barcode has it", () => {
  const rows = [{ key: "a", code: "4000", amount: "500" }, { key: "b", code: "4001", amount: "750" }];
  const sizeFor = (packageSize: string) => {
    const result = readForm({ ...valid, packageSize, barcodes: rows });
    return result.ok ? result.value.packageSize : null;
  };
  expect(sizeFor("")).toBe(500);
  expect(sizeFor("750")).toBe(750);
  expect(sizeFor("999")).toBe(500);
});

test("a loose product's barcodes have no amount", () => {
  const result = readForm({ ...valid, loose: true, barcodes: [{ key: "a", code: "4000", amount: "nonsense" }] });
  expect(result.ok && result.value.barcodes).toEqual([{ code: "4000", amount: null }]);
});

test("shelf life is read per setting, and a food with none set has no row to write", () => {
  const none = readForm({ ...valid, dateType: "" });
  expect(none.ok && hasShelfLife(none.value.shelfLife)).toBe(false);
  const set = readForm({ ...valid, dateType: "use_by", sealedDays: "7", usuallyFrozen: "no" });
  expect(set.ok && set.value.shelfLife).toEqual({ date_type: "use_by", sealed_days: 7, opened_days: null, frozen_days: null, thawed_days: null, usually_frozen: false });
  expect(set.ok && hasShelfLife(set.value.shelfLife)).toBe(true);
  expect(errorsOf({ ...valid, sealedDays: "x", thawedDays: "99999" })).toEqual({ sealed: "days_invalid", thawed: "days_invalid" });
});
