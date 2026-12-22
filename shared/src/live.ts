// The live stream (J8, ERD section 12): what the host sends an open screen, and the cursor arithmetic both sides share.
// The stream is server-sent events at `GET /live`. It first sends one `ready` event, then one message per module event
// (the CloudEvents envelope, `id` set to the event's ID so a browser resends it as `Last-Event-ID` when it reconnects),
// and a comment line now and then to show the connection is alive. No state travels in it: a screen that sees an
// event fetches again what it shows.
// Only `zod` and the UUIDv7 generator: it runs in a browser, on Bun and on Node.js alike.
import { z } from "zod";
import { EVENT_RETENTION_DAYS } from "./events.ts";
import { EventId } from "./ids.ts";
import { createUuidv7Generator } from "./uuid.ts";

/** Where the host serves the stream. */
export const LIVE_PATH = "/live";

/** The name of the first event of every connection. Every other event has no name, so a browser delivers it as a `message`. */
export const LIVE_READY = "ready";

/**
 * What `ready` says. `resumed` is true when the connection carried a `Last-Event-ID` the host could continue from, so the
 * events after it follow and the screen has missed nothing. False means the host starts from now: the screen fetches
 * everything it shows again, because it can't know what it missed (a first connection, or a gap longer than the events are kept).
 */
export const LiveReady = z.object({ resumed: z.boolean() });
export type LiveReady = z.infer<typeof LiveReady>;

/** What a message carries: enough to tell what changed, nothing of the new state. */
export const LiveEvent = z.object({ id: EventId, source: z.string(), type: z.string(), subject: z.string() }).loose();
export type LiveEvent = z.infer<typeof LiveEvent>;

const MS_PER_DAY = 86_400_000;
const zeroBytes = (length: number) => new Uint8Array(length);

/** The smallest event ID a UUIDv7 made at this instant can have, so "the events after it" means "the events from then on". */
export function cursorAt(milliseconds: number): EventId {
  return EventId.parse(createUuidv7Generator({ now: () => milliseconds, randomBytes: zeroBytes })());
}

/** When an event ID was made: its first 48 bits are the Unix time in milliseconds. */
export function timeOfEventId(id: EventId): number {
  return Number.parseInt(id.replaceAll("-", "").slice(0, 12), 16);
}

/** Whether a cursor is older than the events are kept (30 days), so the events after it can no longer all be there. */
export function cursorIsTooOld(id: EventId, nowMilliseconds: number): boolean {
  return nowMilliseconds - timeOfEventId(id) > EVENT_RETENTION_DAYS * MS_PER_DAY;
}
