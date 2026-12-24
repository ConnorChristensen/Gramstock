// The in-memory adapter against the recipes storage test suite.
import { test } from "bun:test";
import { storageTests } from "@gramstock/recipes-contract/storage-suite";
import { createMemoryStorage } from "@gramstock/recipes-memory/memory-storage";

for (const storageTest of storageTests(createMemoryStorage)) {
  test(`storage suite: ${storageTest.name}`, storageTest.run);
}
