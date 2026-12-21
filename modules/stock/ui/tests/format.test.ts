import { expect, test } from "bun:test";
import { formatAmount, formatDate } from "../src/format.ts";

test("small amounts stay in g or ml, large ones go to kg or L", () => {
  expect<string>(formatAmount(500, "g", "en")).toBe("500 g");
  expect<string>(formatAmount(1300, "ml", "en")).toBe("1.3 L");
  expect<string>(formatAmount(1250, "g", "en")).toBe("1.25 kg");
  expect<string>(formatAmount(999.5, "ml", "en")).toBe("999.5 mL");
});

test("numbers follow the locale's decimal separator", () => {
  expect<string>(formatAmount(1300, "ml", "nl")).toBe("1,3 l");
});

test("a household date never shifts a day, whatever the machine's time zone", () => {
  expect<string>(formatDate("2027-01-01", "en")).toBe("Jan 1, 2027");
  expect<string>(formatDate("2027-12-31", "nl")).toBe("31 dec 2027");
});
