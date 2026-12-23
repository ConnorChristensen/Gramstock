import { expect, test } from "bun:test";
import { formatAmount, formatDate, formatDay, formatRelative } from "../src/format.ts";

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

test("a date is a day and month, with the year only when it is another one", () => {
  expect<string>(formatDay("2026-12-27", "2026-12-21", "en")).toBe("Dec 27");
  expect<string>(formatDay("2027-01-03", "2026-12-21", "en")).toBe("Jan 3, 2027");
});

test("how far away a date is goes from days to months to years", () => {
  expect(formatRelative(1, "en")).toBe("tomorrow");
  expect(formatRelative(-5, "en")).toBe("5 days ago");
  expect(formatRelative(60, "en")).toBe("in 2 months");
  expect(formatRelative(800, "en")).toBe("in 2 years");
});
