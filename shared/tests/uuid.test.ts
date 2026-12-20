// Tests of the UUIDv7 generator: format, the timestamp it carries, and that IDs keep increasing
// within a millisecond, when the clock steps back and when the counter runs out.
import { expect, test } from "bun:test";
import { createUuidv7Generator, uuidv7 } from "../src/index.ts";

const UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** A source with a clock the test moves and "random" bytes that are all `fill`. */
function fakeSource(start: number, fill = 0) {
  const clock = { ms: start };
  return {
    clock,
    source: {
      now: () => clock.ms,
      randomBytes: (length: number) => new Uint8Array(length).fill(fill),
    },
  };
}

function timestampOf(id: string): number {
  return Number.parseInt(id.replaceAll("-", "").slice(0, 12), 16);
}

test("makes a version 7, variant 10 UUID", () => {
  expect(uuidv7()).toMatch(UUID_V7);
});

test("carries the clock's millisecond as its first 48 bits", () => {
  const { source } = fakeSource(1_766_000_000_123);
  expect(timestampOf(createUuidv7Generator(source)())).toBe(1_766_000_000_123);
});

test("sets the version and variant bits even when the random bytes are all ones", () => {
  const { source } = fakeSource(1_766_000_000_000, 0xff);
  expect(createUuidv7Generator(source)()).toMatch(UUID_V7);
});

test("IDs made in the same millisecond still increase", () => {
  const { source } = fakeSource(1_766_000_000_000);
  const next = createUuidv7Generator(source);
  const ids = Array.from({ length: 1000 }, next);
  expect(ids).toEqual([...ids].sort());
  expect(new Set(ids).size).toBe(1000);
});

test("IDs made later sort after IDs made earlier", () => {
  const { clock, source } = fakeSource(1_766_000_000_000);
  const next = createUuidv7Generator(source);
  const first = next();
  clock.ms += 1;
  expect(next() > first).toBe(true);
});

test("a clock that steps back does not make IDs go down", () => {
  const { clock, source } = fakeSource(1_766_000_000_000);
  const next = createUuidv7Generator(source);
  const before = next();
  clock.ms -= 5_000;
  const after = next();
  expect(after > before).toBe(true);
  expect(timestampOf(after)).toBe(1_766_000_000_000);
});

test("when the counter runs out in one millisecond the ID borrows the next millisecond", () => {
  const { source } = fakeSource(1_766_000_000_000);
  const next = createUuidv7Generator(source);
  // The counter starts at 0 here and holds 4096 values, so 5000 IDs must overflow it.
  const ids = Array.from({ length: 5000 }, next);
  expect(ids).toEqual([...ids].sort());
  expect(new Set(ids).size).toBe(5000);
  expect(timestampOf(ids[4999] ?? "")).toBeGreaterThan(1_766_000_000_000);
});

test("refuses a clock outside the 48-bit range", () => {
  const { clock, source } = fakeSource(0);
  const next = createUuidv7Generator(source);
  clock.ms = -1;
  expect(() => next()).toThrow(RangeError);
  clock.ms = 2 ** 48;
  expect(() => next()).toThrow(RangeError);
  clock.ms = Number.NaN;
  expect(() => next()).toThrow(RangeError);
});
