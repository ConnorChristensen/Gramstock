import { expect, test } from "bun:test";
import { DEFAULT_PRODUCT_NAME_FORMAT, formatProductName } from "../src/product-name.ts";

const full = { name: "Test Chocolate", amount: "100 g", brand: "Test Brand" };

test("B19: the default pattern shows the name, size and brand", () => {
  expect(formatProductName(DEFAULT_PRODUCT_NAME_FORMAT, full)).toBe("Test Chocolate - 100 g - (Test Brand)");
});

test("B19: a part the product lacks is left out with its brackets and separator", () => {
  expect(formatProductName(DEFAULT_PRODUCT_NAME_FORMAT, { ...full, amount: null })).toBe("Test Chocolate - (Test Brand)");
  expect(formatProductName(DEFAULT_PRODUCT_NAME_FORMAT, { ...full, brand: null })).toBe("Test Chocolate - 100 g");
  expect(formatProductName(DEFAULT_PRODUCT_NAME_FORMAT, { ...full, amount: null, brand: null })).toBe("Test Chocolate");
});

test("B19: a missing part that would have come first takes the separator after it", () => {
  expect(formatProductName("{brand}: {name}", { ...full, brand: null })).toBe("Test Chocolate");
  expect(formatProductName("({brand}) {name}", { ...full, brand: null })).toBe("Test Chocolate");
  expect(formatProductName("{amount}, {brand}: {name}", { ...full, amount: null })).toBe("Test Brand: Test Chocolate");
});

test("B19: everything else shows as typed, at the ends too", () => {
  expect(formatProductName("Buy {name} [{amount}]! {size}", full)).toBe("Buy Test Chocolate [100 g]! {size}");
  expect(formatProductName("Buy {name} [{amount}]!", { ...full, amount: null })).toBe("Buy Test Chocolate!");
});

test("B19: a name that holds a placeholder is not filled in again", () => {
  expect(formatProductName("{name} {brand}", { ...full, name: "{brand}" })).toBe("{brand} Test Brand");
});
