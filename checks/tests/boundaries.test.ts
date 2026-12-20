// Test of the module-boundary check: runs dependency-cruiser on the fixtures next to this file
// and requires exactly the four forbidden imports to be reported (and the allowed one not).

import { expect, test } from "bun:test";
import { join } from "node:path";
import { z } from "zod";

const root = join(import.meta.dir, "..", "..");
const fixtures = join(import.meta.dir, "fixtures", "boundaries");

const report = z.object({
  summary: z.object({
    violations: z.array(z.object({ rule: z.object({ name: z.string() }), from: z.string(), to: z.string() })),
  }),
});

test("the boundary rules refuse exactly the forbidden imports", () => {
  const run = Bun.spawnSync(
    ["bunx", "--no-install", "depcruise", "--config", join(root, ".dependency-cruiser.cjs"), "--output-type", "json", "."],
    { cwd: fixtures, stdout: "pipe", stderr: "pipe" },
  );
  const found = report
    .parse(JSON.parse(run.stdout.toString()))
    .summary.violations.map((v) => `${v.rule.name}: ${v.from} -> ${v.to}`)
    .sort();
  expect(found).toEqual([
    "contract-is-standalone: modules/a/contract/uses-own-src.ts -> modules/a/src/index.ts",
    "module-does-not-use-apps: modules/b/src/uses-host.ts -> host/index.ts",
    "module-uses-only-foreign-contracts: modules/b/src/uses-foreign-internals.ts -> modules/a/src/index.ts",
    "shared-is-a-leaf: shared/uses-module.ts -> modules/a/contract/index.ts",
  ]);
});
