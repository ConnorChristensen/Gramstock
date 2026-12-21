// Tests of the event envelope: the schema a module builds for each event type, the row that is saved,
// and the conversion between them.
import { expect, test } from "bun:test";
import { z } from "zod";
import { Timestamp } from "../src/dates.ts";
import { envelopeOf, EventData, EventRecord, eventSchema, ListEventsInput, MAX_EVENTS_PER_PAGE } from "../src/events.ts";
import { EventId, FoodId, HouseholdId, newId } from "../src/ids.ts";

const FoodCreated = eventSchema("catalog", "catalog.food.created", FoodId, EventData);

function row(): EventRecord {
  return EventRecord.parse({
    id: newId(EventId),
    household_id: newId(HouseholdId),
    type: "catalog.food.created",
    subject: newId(FoodId),
    data: {},
    occurred_at: Timestamp.parse("2026-01-01T10:00:00.000Z"),
  });
}

test("a saved event becomes the envelope its schema accepts", () => {
  const saved = row();
  const event = FoodCreated.parse(envelopeOf("catalog", saved));
  expect<string>(event.id).toBe(saved.id);
  expect(event.specversion).toBe("1.0");
  expect(event.source).toBe("catalog");
  expect<string>(event.time).toBe(saved.occurred_at);
});

test("an event of another type or source is refused by the schema", () => {
  expect(FoodCreated.safeParse({ ...envelopeOf("catalog", row()), type: "catalog.food.archived" }).success).toBe(false);
  expect(FoodCreated.safeParse(envelopeOf("stock", row())).success).toBe(false);
});

test("an event's subject must be the kind of ID its schema names", () => {
  expect(FoodCreated.safeParse({ ...envelopeOf("catalog", row()), subject: "not-an-id" }).success).toBe(false);
});

test("event data holds short texts only", () => {
  expect(EventData.safeParse({ member_id: "x" }).success).toBe(true);
  expect(EventData.safeParse({ nested: { a: "b" } }).success).toBe(false);
  expect(EventData.safeParse({ count: 3 }).success).toBe(false);
});

test("an event row may belong to no household (instance-wide events)", () => {
  expect(EventRecord.safeParse({ ...row(), household_id: null }).success).toBe(true);
});

test("listing events needs no input, and refuses a page that is too big or empty", () => {
  const defaults = ListEventsInput.parse({});
  expect(defaults).toEqual({ after: null, limit: 100 });
  expect(z.safeParse(ListEventsInput, { limit: MAX_EVENTS_PER_PAGE + 1 }).success).toBe(false);
  expect(z.safeParse(ListEventsInput, { limit: 0 }).success).toBe(false);
});
