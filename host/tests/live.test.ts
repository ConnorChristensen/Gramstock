// The live stream (J8): what an open screen receives. The host is the real one on a SQLite file; the stream is read as a browser
// would, as text frames, and ended by cancelling the read, as a closed tab does.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { FoodId, newId } from "@gramstock/shared/ids";
import { cursorAt, LiveEvent, LiveReady } from "@gramstock/shared/live";
import { createApp } from "../src/app.ts";
import { loadConfig } from "../src/config.ts";
import { createHost } from "../src/main.ts";

let folder = "";
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "gramstock-live-"));
});
afterEach(() => {
  rmSync(folder, { recursive: true, force: true });
});

const DAY = 86_400_000;

async function setup(now: () => number = Date.now) {
  const config = loadConfig({ GRAMSTOCK_DEV_MODE: "1", DATABASE_URL: `file:${join(folder, "live.sqlite")}`, GRAMSTOCK_DEV_TIME_ZONE: "Europe/London" });
  const host = await createHost(config);
  const context = await host.jobContext();
  const app = createApp({ db: host.db, identity: host.identity, catalog: host.catalog, stock: host.stock, recipes: host.recipes, nutrition: host.nutrition, planner: host.planner, shopping: host.shopping, ai: host.ai, workflows: host.workflows, lookup: host.lookup, foodLookup: host.foodLookup, contextOf: () => Promise.resolve(context), liveTiming: { pollMilliseconds: 20, heartbeatMilliseconds: 60, sessionCheckMilliseconds: 1 }, now });
  return { app, context };
}

interface Frame {
  readonly event: string | null;
  readonly id: string | null;
  readonly data: string | null;
  readonly retry: string | null;
  readonly comment: boolean;
}

function parseFrame(text: string): Frame {
  const lines = text.split("\n");
  const field = (name: string) => lines.find((line) => line.startsWith(`${name}: `))?.slice(name.length + 2) ?? null;
  return { event: field("event"), id: field("id"), data: field("data"), retry: field("retry"), comment: lines.every((line) => line.startsWith(":")) };
}

/** An open stream: reads frames as they arrive, and ends the connection when asked. */
function open(response: Response) {
  const reader = response.body?.getReader();
  if (reader === undefined) {
    throw new Error("the stream has no body");
  }
  const decoder = new TextDecoder();
  let buffer = "";
  return {
    async next(): Promise<Frame> {
      const deadline = Date.now() + 3000;
      while (!buffer.includes("\n\n")) {
        if (Date.now() > deadline) {
          throw new Error("no frame within 3 seconds");
        }
        const chunk = await Promise.race([reader.read(), new Promise<null>((resolve) => setTimeout(() => { resolve(null); }, 3000))]);
        if (chunk === null || chunk.done) {
          throw new Error("the stream ended");
        }
        buffer += decoder.decode(z.instanceof(Uint8Array).parse(chunk.value), { stream: true });
      }
      const end = buffer.indexOf("\n\n");
      const frame = parseFrame(buffer.slice(0, end));
      buffer = buffer.slice(end + 2);
      return frame;
    },
    /** The next frame that is not a comment line. */
    async nextMessage(): Promise<Frame> {
      for (;;) {
        const frame = await this.next();
        if (!frame.comment) {
          return frame;
        }
      }
    },
    close: () => reader.cancel(),
  };
}

const Event = LiveEvent.extend({ data: z.record(z.string(), z.string()) });

async function createFood(app: Awaited<ReturnType<typeof setup>>["app"], name: string) {
  const id = newId(FoodId);
  const response = await app.request("/catalog/foods", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ kind: "product", id, name, measure: "ml", package_size: 1000 }) });
  expect(response.status).toBe(200);
  return id;
}

test("a new connection starts with ready, then sends each change with its event ID, and a comment while quiet", async () => {
  const { app } = await setup();
  const response = await app.request("/live");
  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toContain("text/event-stream");
  expect(response.headers.get("cache-control")).toBe("no-cache, no-transform");
  const stream = open(response);

  const ready = await stream.next();
  expect(ready.event).toBe("ready");
  expect(ready.retry).toBe("2000");
  expect(LiveReady.parse(JSON.parse(ready.data ?? "null"))).toEqual({ resumed: false });

  // Nothing has changed: the connection says it is alive.
  expect((await stream.next()).comment).toBe(true);

  const food = await createFood(app, "Test Milk 1 L");
  const message = await stream.nextMessage();
  const event = Event.parse(JSON.parse(message.data ?? "null"));
  expect(event).toMatchObject({ source: "catalog", type: "catalog.food.created", subject: food });
  expect(message.id).toBe(event.id);
  expect(message.event).toBeNull();
  await stream.close();
});

test("a screen that reconnects with the last event ID it saw gets what it missed, and nothing it already has", async () => {
  const { app } = await setup();
  const first = await createFood(app, "Test Rice 1 kg");
  const second = await createFood(app, "Test Oats 500 g");
  // Without the household, its person, the plan's settings and the two special categories, made at the start.
  const all = z.array(Event).parse(await (await app.request("/events")).json()).slice(5);
  expect(all.map((event) => event.subject)).toEqual([first, second]);

  const response = await app.request("/live", { headers: { "last-event-id": all[0]?.id ?? "" } });
  const stream = open(response);
  const ready = await stream.next();
  expect(LiveReady.parse(JSON.parse(ready.data ?? "null"))).toEqual({ resumed: true });
  expect(ready.id).toBe(all[0]?.id ?? "");
  const replayed = Event.parse(JSON.parse((await stream.nextMessage()).data ?? "null"));
  expect(replayed.subject).toBe(second);
  // Nothing more is waiting: the next thing is a comment, then a change made after.
  expect((await stream.next()).comment).toBe(true);
  const third = await createFood(app, "Test Flour 1 kg");
  expect(Event.parse(JSON.parse((await stream.nextMessage()).data ?? "null")).subject).toBe(third);
  await stream.close();
});

test("a last event ID older than the events are kept, or not an event ID at all, starts from now and says it did not resume", async () => {
  const now = Date.now();
  const { app } = await setup(() => now);
  await createFood(app, "Test Salt 1 kg");
  for (const sent of [cursorAt(now - 31 * DAY), "nonsense"]) {
    const stream = open(await app.request("/live", { headers: { "last-event-id": sent } }));
    const ready = await stream.next();
    expect(LiveReady.parse(JSON.parse(ready.data ?? "null"))).toEqual({ resumed: false });
    expect(ready.id).toBe(cursorAt(now));
    await stream.close();
  }
});

test("a person without permission to read gets a refusal, not a stream", async () => {
  const config = loadConfig({ GRAMSTOCK_DEV_MODE: "1", DATABASE_URL: `file:${join(folder, "denied.sqlite")}` });
  const host = await createHost(config);
  const context = { ...(await host.jobContext()), permissions: [] };
  const app = createApp({ db: host.db, identity: host.identity, catalog: host.catalog, stock: host.stock, recipes: host.recipes, nutrition: host.nutrition, planner: host.planner, shopping: host.shopping, ai: host.ai, workflows: host.workflows, lookup: host.lookup, foodLookup: host.foodLookup, contextOf: () => Promise.resolve(context) });
  const response = await app.request("/live");
  expect(response.status).toBe(403);
  expect(response.headers.get("content-type")).not.toContain("text/event-stream");
});
