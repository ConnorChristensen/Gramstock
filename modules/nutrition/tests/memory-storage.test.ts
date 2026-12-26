// The in-memory adapter against the nutrition storage test suite.
import { test } from "bun:test";
import { storageTests } from "@gramstock/nutrition-contract/storage-suite";
import { createMemoryStorage } from "@gramstock/nutrition-memory/memory-storage";

for (const storageTest of storageTests(createMemoryStorage)) {
  test(`storage suite: ${storageTest.name}`, storageTest.run);
}
