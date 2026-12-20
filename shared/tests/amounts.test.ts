// Tests of amounts: exact arithmetic (the PRD's two-milks example), refusal of bad numbers with a code,
// the wire form, the built-in spoons, and (compile-time) that grams and millilitres can't be mixed.
import { expect, test } from "bun:test";
import {
  addGrams,
  addMillilitres,
  AmountError,
  compareAmounts,
  Grams,
  grams,
  GramsOnTheWire,
  MAX_AMOUNT,
  Measure,
  millilitres,
  MillilitresOnTheWire,
  subtractGrams,
  subtractMillilitres,
  TABLESPOON,
  TEASPOON,
  toNumber,
} from "../src/index.ts";

/** Type-only checks: the compiler type-checks the callback, but it never runs. */
function compileOnly(_check: () => void): void {}

function codeOf(run: () => unknown): string | undefined {
  try {
    run();
  } catch (error) {
    return error instanceof AmountError ? error.code : "other error";
  }
  return undefined;
}

test("2 L minus 700 ml is 1.3 L, and minus the 300 ml package that is scanned out is 1 L (D8)", () => {
  const left = subtractMillilitres(millilitres(2000), millilitres(700));
  expect(left).toBe(millilitres(1300));
  expect(toNumber(left)).toBe(1300);
  expect(subtractMillilitres(left, millilitres(300))).toBe(millilitres(1000));
});

test("0.1 plus 0.2 g is exactly 0.3 g, where floating point gives 0.30000000000000004", () => {
  expect(0.1 + 0.2).not.toBe(0.3);
  expect(addGrams(grams(0.1), grams(0.2))).toBe(grams(0.3));
});

test("1 g minus 0.9 g is exactly 0.1 g, where floating point gives 0.09999999999999998", () => {
  expect(1 - 0.9).not.toBe(0.1);
  expect(subtractGrams(grams(1), grams(0.9))).toBe(grams(0.1));
});

test("an amount is held as whole thousandths and read back as the same number", () => {
  expect(grams(1.3)).toBe(Grams.parse(1300));
  expect(toNumber(grams(1.3))).toBe(1.3);
  expect(toNumber(grams(0.001))).toBe(0.001);
  expect(toNumber(grams(0))).toBe(0);
});

test("zero and the largest amount are accepted", () => {
  expect(codeOf(() => grams(0))).toBeUndefined();
  expect(codeOf(() => grams(MAX_AMOUNT))).toBeUndefined();
  expect(codeOf(() => grams(123_456_789.123))).toBeUndefined();
});

test("a negative amount is refused with its code", () => {
  expect(codeOf(() => grams(-1))).toBe("negative_amount");
});

test("more than 3 decimals is refused, not rounded", () => {
  expect(codeOf(() => grams(0.0005))).toBe("too_many_decimals");
  expect(codeOf(() => grams(1.2345))).toBe("too_many_decimals");
});

test("an amount over the maximum is refused", () => {
  expect(codeOf(() => grams(MAX_AMOUNT + 1))).toBe("amount_too_large");
});

test("NaN and infinity are refused", () => {
  expect(codeOf(() => grams(Number.NaN))).toBe("not_a_number");
  expect(codeOf(() => grams(Number.POSITIVE_INFINITY))).toBe("not_a_number");
});

test("subtracting more than there is refuses instead of going negative", () => {
  expect(codeOf(() => subtractGrams(grams(1), grams(2)))).toBe("negative_amount");
});

test("compareAmounts orders amounts", () => {
  expect(compareAmounts(grams(1), grams(2))).toBeLessThan(0);
  expect(compareAmounts(grams(2), grams(2))).toBe(0);
  expect(compareAmounts(grams(3), grams(2))).toBeGreaterThan(0);
});

test("a teaspoon is 5 ml and a tablespoon is 15 ml (B7a)", () => {
  expect(TEASPOON).toBe(millilitres(5));
  expect(TABLESPOON).toBe(millilitres(15));
});

test("grams and millilitres can't be mixed", () => {
  compileOnly(() => {
    // @ts-expect-error millilitres are not grams: this line must fail to compile
    addGrams(grams(1), millilitres(1));
    // @ts-expect-error grams are not millilitres: this line must fail to compile
    subtractMillilitres(millilitres(1), grams(1));
    // @ts-expect-error a bare number is not an amount: this line must fail to compile
    toNumber(1300);
  });
});

test("adding past the largest amount is refused", () => {
  expect(codeOf(() => addGrams(grams(MAX_AMOUNT), grams(1)))).toBe("amount_too_large");
  expect(codeOf(() => addMillilitres(millilitres(MAX_AMOUNT), millilitres(0.001)))).toBe("amount_too_large");
  expect(addGrams(grams(MAX_AMOUNT - 1), grams(1))).toBe(grams(MAX_AMOUNT));
});

test("the wire form reads a JSON number into thousandths and writes it back", () => {
  const read = GramsOnTheWire.parse(1.3);
  expect(read).toBe(grams(1.3));
  expect(GramsOnTheWire.encode(read)).toBe(1.3);
  expect(MillilitresOnTheWire.parse(250)).toBe(millilitres(250));
});

test("the wire form refuses bad numbers and says why with a code", () => {
  const result = GramsOnTheWire.safeParse(1.2345);
  expect(result.success).toBe(false);
  expect(result.error?.issues[0]?.message).toBe("too_many_decimals");
  expect(GramsOnTheWire.safeParse(-5).error?.issues[0]?.message).toBe("negative_amount");
  expect(GramsOnTheWire.safeParse("5").success).toBe(false);
});

test("a measure is g or ml and nothing else", () => {
  expect(Measure.safeParse("g").success).toBe(true);
  expect(Measure.safeParse("ml").success).toBe(true);
  expect(Measure.safeParse("oz").success).toBe(false);
});
