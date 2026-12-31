// E11: a timer is read off the clock, so it is right however long the screen slept.
import { expect, test } from "bun:test";
import { clockText, extended, inOrder, paused, remaining, resumed, started } from "../src/cook-timers.ts";

const timer = started({ id: "a", name: "Test", step: 1, seconds: 600 }, 1000);

test("a paused timer keeps what was left, and counts on from there", () => {
  const held = paused(timer, 61_000);
  expect(remaining(held, 1_000_000)).toBe(540_000);
  expect(remaining(resumed(held, 1_000_000), 1_010_000)).toBe(530_000);
});

test("a minute more adds to what is left; on one whose time is up it is a minute from now", () => {
  expect(remaining(extended(timer, 1000), 1000)).toBe(660_000);
  expect(remaining(extended(paused(timer, 1000), 5000), 9000)).toBe(660_000);
  const over = extended(timer, 700_000);
  expect([remaining(over, 700_000), over.total]).toEqual([60_000, 60_000]);
});

test("those whose time is up come first, and time reads as a clock", () => {
  const short = started({ id: "b", name: "Test 2", step: 2, seconds: 1 }, 1000);
  expect(inOrder([timer, short], 5000).map((each) => each.id)).toEqual(["b", "a"]);
  expect([clockText(4_800_000), clockText(12_000), clockText(-1)]).toEqual(["1:20:00", "0:12", "0:00"]);
});
