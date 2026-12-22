// The live connection (J8) against a stand-in for the browser's EventSource: what marks the screens stale, what it says while it
// is not connected, and how it comes back.
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { LiveUpdates, useLiveStatus } from "../src/live/live-updates.tsx";

class FakeEventSource {
  static readonly CLOSED = 2;
  static all: FakeEventSource[] = [];
  readyState = 0;
  closed = false;
  readonly listeners = new Map<string, ((message: MessageEvent) => void)[]>();
  constructor(readonly url: string) {
    FakeEventSource.all.push(this);
  }
  addEventListener(type: string, listener: (message: MessageEvent) => void) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }
  close() {
    this.closed = true;
  }
  emit(type: string, init: { data?: string; lastEventId?: string } = {}) {
    for (const listener of this.listeners.get(type) ?? []) {
      listener(new MessageEvent(type, { data: init.data ?? "", lastEventId: init.lastEventId ?? "" }));
    }
  }
}

const EVENT = { id: "01900000-0000-7000-8000-0000000000aa", source: "stock", type: "stock.package.changed", subject: "x" };
const SECOND = { ...EVENT, id: "01900000-0000-7000-8000-0000000000ab" };

beforeEach(() => {
  FakeEventSource.all = [];
  vi.stubGlobal("EventSource", FakeEventSource);
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function latest(): FakeEventSource {
  const source = FakeEventSource.all.at(-1);
  if (source === undefined) {
    throw new Error("no connection was opened");
  }
  return source;
}

/** How many times the screen's data was read. */
const reads = { count: 0 };

function Screen() {
  const status = useLiveStatus();
  useQuery({
    queryKey: ["stock"],
    queryFn: () => {
      reads.count += 1;
      return reads.count;
    },
  });
  return <p>{status}</p>;
}

async function start() {
  reads.count = 0;
  render(
    <QueryClientProvider client={new QueryClient()}>
      <LiveUpdates address="/api">
        <Screen />
      </LiveUpdates>
    </QueryClientProvider>,
  );
  await act(() => vi.advanceTimersByTimeAsync(0));
}

test("connects to the host's stream on the page's own address, and is live once it opens", async () => {
  await start();
  expect(latest().url).toBe("/api/live");
  expect(screen.getByText("connecting")).toBeTruthy();
  await act(() => {
    latest().emit("open");
    return Promise.resolve();
  });
  expect(screen.getByText("live")).toBeTruthy();
});

test("a first connection fetches everything again, and a resumed one fetches only when an event arrives", async () => {
  await start();
  expect(reads.count).toBe(1);
  await act(async () => {
    latest().emit("ready", { data: JSON.stringify({ resumed: false }), lastEventId: "01900000-0000-7000-8000-000000000001" });
    await vi.advanceTimersByTimeAsync(0);
  });
  expect(reads.count).toBe(2);

  await act(async () => {
    latest().emit("ready", { data: JSON.stringify({ resumed: true }), lastEventId: "01900000-0000-7000-8000-000000000001" });
    await vi.advanceTimersByTimeAsync(0);
  });
  expect(reads.count).toBe(2);

  // Events that arrive together make one fetch; a message that is not an event makes none.
  await act(async () => {
    latest().emit("message", { data: JSON.stringify(EVENT), lastEventId: EVENT.id });
    latest().emit("message", { data: JSON.stringify(SECOND), lastEventId: SECOND.id });
    latest().emit("message", { data: "not json" });
    await vi.advanceTimersByTimeAsync(500);
  });
  expect(reads.count).toBe(3);
});

test("says it is not live when the connection fails, and is live again when the browser reconnects", async () => {
  await start();
  await act(() => {
    latest().emit("open");
    return Promise.resolve();
  });
  await act(() => {
    latest().emit("error");
    return Promise.resolve();
  });
  expect(screen.getByText("offline")).toBeTruthy();
  // The browser is still trying (it did not close the connection): nothing new is opened by hand.
  expect(FakeEventSource.all).toHaveLength(1);
  await act(() => {
    latest().emit("open");
    return Promise.resolve();
  });
  expect(screen.getByText("live")).toBeTruthy();
});

test("when the browser gives up, opens a new connection that names the last event it saw", async () => {
  await start();
  await act(() => {
    latest().emit("message", { data: JSON.stringify(EVENT), lastEventId: EVENT.id });
    return Promise.resolve();
  });
  await act(() => {
    latest().readyState = FakeEventSource.CLOSED;
    latest().emit("error");
    return Promise.resolve();
  });
  expect(screen.getByText("offline")).toBeTruthy();
  expect(FakeEventSource.all).toHaveLength(1);
  await act(() => vi.advanceTimersByTimeAsync(2500));
  expect(FakeEventSource.all).toHaveLength(2);
  expect(latest().url).toBe(`/api/live?last_event_id=${EVENT.id}`);
});

test("closes the connection when the screen goes away", async () => {
  await start();
  const source = latest();
  cleanup();
  expect(source.closed).toBe(true);
});
