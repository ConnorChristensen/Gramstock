// The in-memory adapter against the catalog's storage test suite, plus what only it promises:
// transactions queue instead of interleaving.
import { expect, test } from "bun:test";
import { createMemoryStorage } from "@gramstock/catalog-memory/memory-storage";
import { storageTests } from "@gramstock/catalog-contract/storage-suite";

for (const storageTest of storageTests(createMemoryStorage)) {
  test(`storage suite: ${storageTest.name}`, storageTest.run);
}

test("transactions run one after another, even when started together", async () => {
  const storage = createMemoryStorage();
  const order: string[] = [];
  const slow = storage.transaction(async () => {
    order.push("slow starts");
    await Promise.resolve();
    await Promise.resolve();
    order.push("slow ends");
  });
  const quick = storage.transaction(() => {
    order.push("quick");
    return Promise.resolve();
  });
  await Promise.all([slow, quick]);
  expect(order).toEqual(["slow starts", "slow ends", "quick"]);
});
