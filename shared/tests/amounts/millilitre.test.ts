// Tests of millilitres: the PRD's two-milks example, the wire form, the largest amount and the built-in spoons.
import { expect, test } from "bun:test";
import { millilitre, TABLESPOON, TEASPOON } from "../../src/amounts/millilitre.ts";
import { MAX_AMOUNT, toNumber } from "../../src/amounts/shared.ts";

test("2 L minus 700 ml is 1.3 L, and minus the 300 ml package that is scanned out is 1 L (D8)", () => {
  const left = millilitre.subtract(millilitre.of(2000), millilitre.of(700));
  expect(left).toBe(millilitre.of(1300));
  expect(toNumber(left)).toBe(1300);
  expect(millilitre.subtract(left, millilitre.of(300))).toBe(millilitre.of(1000));
});

test("adding past the largest amount is refused", () => {
  expect(() => millilitre.add(millilitre.of(MAX_AMOUNT), millilitre.of(0.001))).toThrow("amount_too_large");
});

test("the wire form reads a JSON number into thousandths", () => {
  expect(millilitre.onTheWire.parse(250)).toBe(millilitre.of(250));
});

test("a teaspoon is 5 ml and a tablespoon is 15 ml (B7a)", () => {
  expect(TEASPOON).toBe(millilitre.of(5));
  expect(TABLESPOON).toBe(millilitre.of(15));
});
