import { expect, test } from "bun:test";
import { readTimes, timesAmount, timesDown, timesUp } from "../src/times.ts";

test("a multiplier is typed with a point or a comma, above 0, with at most 3 decimals", () => {
  expect(["1", "0.5", "1,75", ".5", "2.", " 3 ", "0.125"].map(readTimes)).toEqual([1, 0.5, 1.75, 0.5, 2, 3, 0.125]);
  expect(["", "0", "0.0", "-1", "abc", "1.2.3", "1.0001", ".", "1e3", "1 000"].map(readTimes)).toEqual(Array.from({ length: 10 }, () => null));
});

test("the buttons go to the next whole number, and never below 1", () => {
  expect([1, 1.5, 2, 0.5].map(timesUp)).toEqual([2, 2, 3, 1]);
  expect([3, 1.5, 2, 1, 0.5].map(timesDown)).toEqual([2, 1, 1, 1, 1]);
});

test("a multiplied amount has no floating-point leftovers", () => {
  expect(timesAmount(7, 1.1)).toBe(7.7);
});
