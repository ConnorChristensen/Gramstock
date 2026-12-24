// The in-memory adapter against the identity storage test suite.
import { test } from "bun:test";
import { storageTests } from "@gramstock/identity-contract/storage-suite";
import { createMemoryStorage } from "@gramstock/identity-memory/memory-storage";

for (const storageTest of storageTests(createMemoryStorage)) {
  test(`storage suite: ${storageTest.name}`, storageTest.run);
}
