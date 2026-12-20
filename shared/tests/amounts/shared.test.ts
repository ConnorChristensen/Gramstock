// Tests of what grams and millilitres share: refusal of bad numbers with a code, reading and
// comparing amounts, the measure, and (compile-time) that the units can't be mixed.
import { expect, test } from "bun:test";
import { gram, Grams } from "../../src/amounts/gram.ts";
import { millilitre } from "../../src/amounts/millilitre.ts";
import { AmountError, compareAmounts, MAX_AMOUNT, Measure, toNumber } from "../../src/amounts/shared.ts";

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

test("an amount is held as whole thousandths and read back as the same number", () => {
  expect(gram.of(1.3)).toBe(Grams.parse(1300));
  expect(toNumber(gram.of(1.3))).toBe(1.3);
  expect(toNumber(gram.of(0.001))).toBe(0.001);
  expect(toNumber(gram.of(0))).toBe(0);
});

test("zero and the largest amount are accepted", () => {
  expect(codeOf(() => gram.of(0))).toBeUndefined();
  expect(codeOf(() => gram.of(MAX_AMOUNT))).toBeUndefined();
  expect(codeOf(() => gram.of(123_456_789.123))).toBeUndefined();
});

test("a negative amount is refused with its code", () => {
  expect(codeOf(() => gram.of(-1))).toBe("negative_amount");
});

test("more than 3 decimals is refused, not rounded", () => {
  expect(codeOf(() => gram.of(0.0005))).toBe("too_many_decimals");
  expect(codeOf(() => gram.of(1.2345))).toBe("too_many_decimals");
});

test("an amount over the maximum is refused", () => {
  expect(codeOf(() => gram.of(MAX_AMOUNT + 1))).toBe("amount_too_large");
});

test("NaN and infinity are refused", () => {
  expect(codeOf(() => gram.of(Number.NaN))).toBe("not_a_number");
  expect(codeOf(() => gram.of(Number.POSITIVE_INFINITY))).toBe("not_a_number");
});

test("subtracting more than there is refuses instead of going negative", () => {
  expect(codeOf(() => gram.subtract(gram.of(1), gram.of(2)))).toBe("negative_amount");
});

test("compareAmounts orders amounts", () => {
  expect(compareAmounts(gram.of(1), gram.of(2))).toBeLessThan(0);
  expect(compareAmounts(gram.of(2), gram.of(2))).toBe(0);
  expect(compareAmounts(gram.of(3), gram.of(2))).toBeGreaterThan(0);
});

test("grams and millilitres can't be mixed", () => {
  compileOnly(() => {
    // @ts-expect-error millilitres are not grams: this line must fail to compile
    gram.add(gram.of(1), millilitre.of(1));
    // @ts-expect-error grams are not millilitres: this line must fail to compile
    millilitre.subtract(millilitre.of(1), gram.of(1));
    // @ts-expect-error a bare number is not an amount: this line must fail to compile
    toNumber(1300);
  });
});

test("the wire form refuses bad numbers and says why with a code", () => {
  const result = gram.onTheWire.safeParse(1.2345);
  expect(result.success).toBe(false);
  expect(result.error?.issues[0]?.message).toBe("too_many_decimals");
  expect(gram.onTheWire.safeParse(-5).error?.issues[0]?.message).toBe("negative_amount");
  expect(gram.onTheWire.safeParse("5").success).toBe(false);
});

test("a measure is g or ml and nothing else", () => {
  expect(Measure.safeParse("g").success).toBe(true);
  expect(Measure.safeParse("ml").success).toBe(true);
  expect(Measure.safeParse("oz").success).toBe(false);
});
