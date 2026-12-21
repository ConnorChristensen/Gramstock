// Events (ERD section 12): what a module announces when a household's data changes, as short CloudEvents.
// An event says what changed, never the new state: a receiver that needs more asks the module's API. Each
// module saves its events in its own `<module>_event` table in the same transaction as the change, and
// serves them with `listEvents`; the host reads them to feed open screens (J8).
// This file holds what every module's events share: the envelope, the stored row and the paging input.
// A module's own event types are in its `contract/src/events.ts`.
import { z } from "zod";
import { Timestamp } from "./dates.ts";
import { EventId, HouseholdId } from "./ids.ts";
import type { ModuleName } from "./request-context.ts";

/** Events are kept this long, then deleted (ERD section 12, rule 7). */
export const EVENT_RETENTION_DAYS = 30;

/** The most events one `listEvents` call returns. */
export const MAX_EVENTS_PER_PAGE = 1000;

/** What an event carries beyond its subject: short texts (IDs, codes), never sentences or whole rows. */
export const EventData = z.record(z.string(), z.string());
export type EventData = z.infer<typeof EventData>;

/**
 * The schema of one event type: the CloudEvents attributes (`specversion`, `id`, `source`, `type`,
 * `subject`, `time`, `data`) and `household`, an extension attribute that says whose change it is, so the
 * host can send each household only its own events (A6). `id` is a UUIDv7, so it also orders events.
 */
export function eventSchema<
  const Source extends ModuleName,
  const Type extends string,
  Subject extends z.ZodType<string>,
  Data extends z.ZodType<EventData>,
>(source: Source, type: Type, subject: Subject, data: Data) {
  return z.object({
    specversion: z.literal("1.0"),
    id: EventId,
    source: z.literal(source),
    household: HouseholdId.nullable(),
    type: z.literal(type),
    subject,
    time: Timestamp,
    data,
  });
}

/** A saved event: one row of a module's `<module>_event` table. `household_id` is null for instance-wide events. */
export const EventRecord = z.object({
  id: EventId,
  household_id: HouseholdId.nullable(),
  type: z.string(),
  subject: z.string(),
  data: EventData,
  occurred_at: Timestamp,
});
export type EventRecord = z.infer<typeof EventRecord>;

/** The row as the envelope a receiver parses with the module's event schema. */
export function envelopeOf(source: ModuleName, row: EventRecord) {
  return {
    specversion: "1.0",
    id: row.id,
    source,
    household: row.household_id,
    type: row.type,
    subject: row.subject,
    time: row.occurred_at,
    data: row.data,
  };
}

/** `GET /events?after=<id>`: the household's events after one, oldest first. Without `after`, from the oldest kept. */
export const ListEventsInput = z.object({
  after: EventId.nullable().default(null),
  limit: z.int().min(1).max(MAX_EVENTS_PER_PAGE).default(100),
});
export type ListEventsInput = z.input<typeof ListEventsInput>;
