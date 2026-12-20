import { expect, test } from "bun:test";
import { join } from "node:path";

const shared = join(import.meta.dir, "..", "..", "shared");

// `commander` is a dependency of dependency-cruiser, not of shared/. With a hoisted
// node_modules it would resolve from shared/; the isolated linker (bunfig.toml) must refuse it.
test("a package imports what it declares", () => {
  expect(() => Bun.resolveSync("zod", shared)).not.toThrow();
});

test("a package cannot import a dependency it did not declare", () => {
  expect(() => Bun.resolveSync("commander", shared)).toThrow();
});
