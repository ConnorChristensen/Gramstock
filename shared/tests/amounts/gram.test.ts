// Tests of grams: exact sums and differences, the wire form, and the largest amount.
import { expect, test } from "bun:test";
import { gram } from "../../src/amounts/gram.ts";
import { MAX_AMOUNT } from "../../src/amounts/shared.ts";

test("0.1 plus 0.2 g is exactly 0.3 g, where floating point gives 0.30000000000000004", () => {
  expect(0.1 + 0.2).not.toBe(0.3);
  expect(gram.add(gram.of(0.1), gram.of(0.2))).toBe(gram.of(0.3));
});

test("1 g minus 0.9 g is exactly 0.1 g, where floating point gives 0.09999999999999998", () => {
  expect(1 - 0.9).not.toBe(0.1);
  expect(gram.subtract(gram.of(1), gram.of(0.9))).toBe(gram.of(0.1));
});

test("adding past the largest amount is refused", () => {
  expect(() => gram.add(gram.of(MAX_AMOUNT), gram.of(1))).toThrow("amount_too_large");
  expect(gram.add(gram.of(MAX_AMOUNT - 1), gram.of(1))).toBe(gram.of(MAX_AMOUNT));
});

test("the wire form reads a JSON number into thousandths and writes it back", () => {
  const read = gram.onTheWire.parse(1.3);
  expect(read).toBe(gram.of(1.3));
  expect(gram.onTheWire.encode(read)).toBe(1.3);
});
