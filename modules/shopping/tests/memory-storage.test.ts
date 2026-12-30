// The in-memory adapter against the shopping storage test suite.
import { test } from "bun:test";
import { storageTests } from "@gramstock/shopping-contract/storage-suite";
import { createMemoryStorage } from "@gramstock/shopping-memory/memory-storage";

for (const storageTest of storageTests(createMemoryStorage)) {
  test(`storage suite: ${storageTest.name}`, storageTest.run);
}
