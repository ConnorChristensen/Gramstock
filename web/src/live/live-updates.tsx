"use client";
// Live updates (J8): follows the host's stream and marks what the open screens show as stale, so TanStack Query fetches it again.
// An event says only that something changed, so any event marks every active query stale; the screens are small, a refetch is
// cheap, and which screen shows what stays the screens' business. The stream carries no state.
// A native app could follow the same stream: what it needs is in `@gramstock/shared/live`; only the browser's `EventSource` is here.
import { useQueryClient } from "@tanstack/react-query";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { LIVE_PATH, LIVE_READY, LiveEvent, LiveReady } from "@gramstock/shared/live";

/** `connecting` until the stream first opens, so a page does not flash "not live" while it loads. */
export type LiveStatus = "connecting" | "live" | "offline";

const LiveStatusContext = createContext<LiveStatus>("connecting");

/** Whether this screen is receiving changes now. */
export function useLiveStatus(): LiveStatus {
  return useContext(LiveStatusContext);
}

/** Events that arrive together (a cook changes many rows) mark everything stale once. */
const BATCH_MILLISECONDS = 100;
/** The wait before opening a new connection when the browser gave up on the old one (the host was down, answered with an error). */
const REOPEN_MILLISECONDS = 2000;

/**
 * Must sit inside the query client's provider. `address` is where the stream is, a path on the page's own origin. `off`
 * on a page without a session. `signedOut` is asked when the host refuses the stream, so it isn't asked for again.
 */
export function LiveUpdates(props: { address: string; off?: boolean; signedOut?: () => Promise<boolean>; children: ReactNode }) {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<LiveStatus>("connecting");

  const { address, off, signedOut } = props;
  useEffect(() => {
    if (off === true) {
      return;
    }
    let source: EventSource | null = null;
    let batch: ReturnType<typeof setTimeout> | null = null;
    let reopen: ReturnType<typeof setTimeout> | null = null;
    let lastId: string | null = null;
    let stopped = false;

    const refetch = () => {
      void queryClient.invalidateQueries();
    };
    const again = () => {
      if (!stopped) {
        reopen = setTimeout(open, REOPEN_MILLISECONDS);
      }
    };
    const open = () => {
      // A browser reconnects by itself after a dropped connection and sends the last event ID it saw. After one it gave up on,
      // this makes a new connection and says that ID itself.
      const url = lastId === null ? address + LIVE_PATH : `${address}${LIVE_PATH}?last_event_id=${encodeURIComponent(lastId)}`;
      const next = new EventSource(url);
      source = next;
      next.addEventListener("open", () => { setStatus("live"); });
      next.addEventListener(LIVE_READY, (message) => {
        lastId = message.lastEventId === "" ? lastId : message.lastEventId;
        const ready = LiveReady.safeParse(parseJson(message.data));
        // Missed changes can't be known when the host could not continue from where the screen left off: fetch it all again.
        if (!ready.success || !ready.data.resumed) {
          refetch();
        }
        setStatus("live");
      });
      next.addEventListener("message", (message) => {
        lastId = message.lastEventId === "" ? lastId : message.lastEventId;
        if (!LiveEvent.safeParse(parseJson(message.data)).success) {
          return;
        }
        batch ??= setTimeout(() => {
          batch = null;
          refetch();
        }, BATCH_MILLISECONDS);
      });
      next.addEventListener("error", () => {
        setStatus("offline");
        // `CLOSED` means the browser will not try again by itself.
        if (next.readyState === EventSource.CLOSED && !stopped) {
          if (signedOut === undefined) {
            again();
          } else {
            signedOut().then((gone) => {
              if (!gone) {
                again();
              }
            }, again);
          }
        }
      });
    };
    open();

    return () => {
      stopped = true;
      source?.close();
      if (batch !== null) {
        clearTimeout(batch);
      }
      if (reopen !== null) {
        clearTimeout(reopen);
      }
    };
  }, [address, off, signedOut, queryClient]);

  return <LiveStatusContext value={status}>{props.children}</LiveStatusContext>;
}

function parseJson(text: unknown): unknown {
  if (typeof text !== "string") {
    return null;
  }
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
