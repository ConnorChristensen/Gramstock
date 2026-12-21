// What is typed when adding packages, read into what the API takes (D1, C6): the same digits in both orders, and every refusal as a code.
import { expect, test } from "bun:test";
import { parseAmount, parseCount, parseDateText } from "../src/add-form.ts";

test("a count is a whole number from 1 to 100", () => {
  expect(parseCount(" 3 ")).toEqual({ ok: true, value: 3 });
  expect(parseCount("100")).toEqual({ ok: true, value: 100 });
  for (const text of ["", "0", "101", "2.5", "-1", "abc"]) {
    expect(parseCount(text)).toEqual({ ok: false, error: "count_invalid" });
  }
});

test("an amount takes a comma or a point and at most three decimals, and must be above zero", () => {
  expect(parseAmount("250")).toEqual({ ok: true, value: 250 });
  expect(parseAmount("250,5")).toEqual({ ok: true, value: 250.5 });
  expect(parseAmount("0.125")).toEqual({ ok: true, value: 0.125 });
  for (const text of ["", "0", "0,0", "1,2345", "1e3", "-5", "1,000,5"]) {
    expect(parseAmount(text)).toEqual({ ok: false, error: "amount_invalid" });
  }
});

test("a typed date is read in the household's order, an empty box means no date, and a bad one is a code", () => {
  expect(parseDateText("150327", "dmy")).toEqual({ ok: true, value: "2027-03-15" });
  expect(parseDateText("031527", "mdy")).toEqual({ ok: true, value: "2027-03-15" });
  expect(parseDateText("03/27", "dmy")).toEqual({ ok: true, value: "2027-03-31" });
  expect(parseDateText("  ", "dmy")).toEqual({ ok: true, value: null });
  expect(parseDateText("9999", "dmy")).toEqual({ ok: false, error: "invalid_date" });
  expect(parseDateText("12", "dmy")).toEqual({ ok: false, error: "wrong_length" });
  expect(parseDateText("abc", "dmy")).toEqual({ ok: false, error: "not_a_date_text" });
});
