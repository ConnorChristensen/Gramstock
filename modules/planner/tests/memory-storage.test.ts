// The in-memory adapter against the planner storage test suite.
import { test } from "bun:test";
import { storageTests } from "@gramstock/planner-contract/storage-suite";
import { createMemoryStorage } from "@gramstock/planner-memory/memory-storage";

for (const storageTest of storageTests(createMemoryStorage)) {
  test(`storage suite: ${storageTest.name}`, storageTest.run);
}
