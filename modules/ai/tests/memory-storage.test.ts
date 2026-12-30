// The in-memory adapter against the ai storage test suite.
import { test } from "bun:test";
import { storageTests } from "@gramstock/ai-contract/storage-suite";
import { createMemoryStorage } from "@gramstock/ai-memory/memory-storage";

for (const storageTest of storageTests(createMemoryStorage)) {
  test(`storage suite: ${storageTest.name}`, storageTest.run);
}
