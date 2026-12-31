// The live stream's loop (J8, ERD section 12): one open screen's connection. It follows the modules' event tables, which are
// the one record of what changed, and sends each new event as it appears. Polling a SQLite table once a second costs a
// household next to nothing, needs no way for a module to call the host, and works the same when modules later run in
// other processes (the host then follows each module's `GET /events`). The first read after `after` is also the catch-up for a
// screen that reconnects.
import type { SSEStreamingApi } from "hono/streaming";
import { MAX_EVENTS_PER_PAGE } from "@gramstock/shared/events";
import type { EventId } from "@gramstock/shared/ids";
import { LIVE_READY } from "@gramstock/shared/live";
import type { LiveReady } from "@gramstock/shared/live";
import type { RequestContext } from "@gramstock/shared/request-context";

/** Reads the installed modules' events after one, oldest first, at most `limit` (the same read as `GET /events`). */
export type ReadEvents = (request: RequestContext, input: { after: EventId | null; limit: number }) => Promise<readonly { readonly id: EventId }[]>;

export interface LiveTiming {
  /** How long to wait before looking for new events again. */
  readonly pollMilliseconds: number;
  /** How long a quiet connection waits before sending a comment line, so the connection and anything between is kept open. */
  readonly heartbeatMilliseconds: number;
  /** How often the session is looked at again: a stream stays open for hours, and ends with it (A1). */
  readonly sessionCheckMilliseconds: number;
}

/** The delay a browser waits before it reconnects, sent with `ready` so it is the host's choice and not each browser's. */
const RECONNECT_MILLISECONDS = 2000;

/** Says what the connection is (`ready`, with the cursor as its ID), then sends every event after it until the screen or its session goes away. */
export async function followEvents(
  stream: SSEStreamingApi,
  options: { request: RequestContext; recheck: () => Promise<RequestContext | null>; read: ReadEvents; start: EventId; ready: LiveReady; timing: LiveTiming; now?: () => number },
): Promise<void> {
  const now = options.now ?? Date.now;
  await stream.writeSSE({ event: LIVE_READY, id: options.start, retry: RECONNECT_MILLISECONDS, data: JSON.stringify(options.ready) });
  let after: EventId = options.start;
  let lastWrite = now();
  let request = options.request;
  let checked = now();
  while (!stream.aborted && !stream.closed) {
    if (now() - checked >= options.timing.sessionCheckMilliseconds) {
      const current = await options.recheck();
      if (current === null) {
        return;
      }
      request = current;
      checked = now();
    }
    const events = await options.read(request, { after, limit: MAX_EVENTS_PER_PAGE });
    for (const event of events) {
      await stream.writeSSE({ id: event.id, data: JSON.stringify(event) });
      after = event.id;
      lastWrite = now();
    }
    if (events.length >= MAX_EVENTS_PER_PAGE) {
      continue;
    }
    if (now() - lastWrite >= options.timing.heartbeatMilliseconds) {
      await stream.write(": alive\n\n");
      lastWrite = now();
    }
    await stream.sleep(options.timing.pollMilliseconds);
  }
}
