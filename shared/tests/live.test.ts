import { expect, test } from "bun:test";
import { uuidv7 } from "../src/uuid.ts";
import { EventId } from "../src/ids.ts";
import { cursorAt, cursorIsTooOld, timeOfEventId } from "../src/live.ts";

const DAY = 86_400_000;

test("a cursor is a valid event ID that sorts before every event made at or after that instant", () => {
  const now = Date.now();
  const cursor = cursorAt(now);
  expect(EventId.safeParse(cursor).success).toBe(true);
  expect(timeOfEventId(cursor)).toBe(now);
  expect(cursor < EventId.parse(uuidv7())).toBe(true);
  expect(cursorAt(now - 1) < cursor).toBe(true);
});

test("the time of an event ID is the time it was made", () => {
  const before = Date.now();
  const id = EventId.parse(uuidv7());
  expect(timeOfEventId(id)).toBeGreaterThanOrEqual(before);
  expect(timeOfEventId(id)).toBeLessThanOrEqual(Date.now());
});

test("a cursor older than the 30 days events are kept is too old, one at the edge is not", () => {
  const now = Date.UTC(2027, 0, 31, 12);
  expect(cursorIsTooOld(cursorAt(now - 30 * DAY), now)).toBe(false);
  expect(cursorIsTooOld(cursorAt(now - 30 * DAY - 1), now)).toBe(true);
  expect(cursorIsTooOld(cursorAt(now), now)).toBe(false);
});
