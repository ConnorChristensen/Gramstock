// Tests of the serializer: work runs one after another, in the order given, and a failure doesn't stop the queue.
import { expect, test } from "bun:test";
import { createSerializer } from "../src/serializer.ts";

test("work started together runs one after another, in order", async () => {
  const serialize = createSerializer();
  const order: string[] = [];
  const slow = serialize(async () => {
    order.push("slow starts");
    await Promise.resolve();
    await Promise.resolve();
    order.push("slow ends");
    return 1;
  });
  const quick = serialize(() => {
    order.push("quick");
    return Promise.resolve(2);
  });
  expect(await Promise.all([slow, quick])).toEqual([1, 2]);
  expect(order).toEqual(["slow starts", "slow ends", "quick"]);
});

test("a failure is passed on to its caller and the next work still runs", async () => {
  const serialize = createSerializer();
  const failing = serialize(() => Promise.reject(new Error("boom")));
  const next = serialize(() => Promise.resolve("ok"));
  await expect(failing).rejects.toThrow("boom");
  expect(await next).toBe("ok");
});

test("two serializers don't wait for each other", async () => {
  const first = createSerializer();
  const second = createSerializer();
  let release: () => void = () => undefined;
  const held = first(() => new Promise<void>((resolve) => { release = resolve; }));
  expect(await second(() => Promise.resolve("free"))).toBe("free");
  release();
  await held;
});
