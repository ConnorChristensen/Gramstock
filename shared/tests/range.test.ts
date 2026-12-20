// Tests of Range: the ends must be in order, mixing units is a compile error, and an exact range has no spread.
import { expect, test } from "bun:test";
import { gram } from "../src/amounts/gram.ts";
import { millilitre } from "../src/amounts/millilitre.ts";
import { exactRange, GramsRange, isExact, MillilitresRange, RANGE_OUT_OF_ORDER } from "../src/range.ts";

test("a range with its ends in order is accepted", () => {
  const range = GramsRange.parse({ min: 100, avg: 150, max: 200 });
  expect(range.avg).toBe(gram.of(0.15));
  expect(GramsRange.safeParse({ min: 100, avg: 100, max: 100 }).success).toBe(true);
});

test("a range with its ends out of order is refused with a code", () => {
  for (const ends of [
    { min: 200, avg: 150, max: 100 },
    { min: 100, avg: 300, max: 200 },
    { min: 150, avg: 100, max: 200 },
  ]) {
    const result = GramsRange.safeParse(ends);
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe(RANGE_OUT_OF_ORDER);
  }
});

test("a range with an end missing or negative is refused", () => {
  expect(GramsRange.safeParse({ min: 100, max: 200 }).success).toBe(false);
  expect(GramsRange.safeParse({ min: -1, avg: 100, max: 200 }).success).toBe(false);
});

test("an exact range has all three ends the same, and no spread", () => {
  const range = exactRange(gram.of(5));
  expect(range).toEqual({ min: gram.of(5), avg: gram.of(5), max: gram.of(5) });
  expect(isExact(range)).toBe(true);
  expect(isExact({ min: gram.of(1), max: gram.of(2) })).toBe(false);
});

test("a range of grams is not a range of millilitres", () => {
  const millilitreRange = MillilitresRange.parse({ min: 1000, avg: 2000, max: 3000 });
  expect(millilitreRange.min).toBe(millilitre.of(1));
  // @ts-expect-error millilitres are not grams: this line must fail to compile
  const asGrams: GramsRange = millilitreRange;
  expect(asGrams.min).toBeDefined();
});
