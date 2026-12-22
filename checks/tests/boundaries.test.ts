// Test of the module-boundary check: runs dependency-cruiser on the fixtures next to this file
// and requires exactly the seven forbidden imports to be reported (and the allowed one not).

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
    "only-module-screens-use-ui: modules/b/src/uses-ui.ts -> ui/button.ts",
    "shared-is-a-leaf: shared/uses-module.ts -> modules/a/contract/index.ts",
    "source-uses-only-shared: sources/x/uses-module.ts -> modules/a/contract/index.ts",
    "ui-is-a-leaf: ui/uses-module.ts -> modules/a/contract/index.ts",
  ]);
});

// Packages import each other by name (`@gramstock/shared/ids`). The rules only work if the check follows
// such an import to the real file in the repository; if it didn't, every cross-package import would
// look unresolvable or invisible to the rules.
test("an import by package name resolves to the real file in the repository", () => {
  const run = Bun.spawnSync(
    ["bunx", "--no-install", "depcruise", "--config", join(root, ".dependency-cruiser.cjs"), "--output-type", "json", "modules/catalog/contract/src/errors.ts"],
    { cwd: root, stdout: "pipe", stderr: "pipe" },
  );
  const resolved = z
    .object({ modules: z.array(z.object({ dependencies: z.array(z.object({ module: z.string(), resolved: z.string() })) })) })
    .parse(JSON.parse(run.stdout.toString()))
    .modules.flatMap((module) => module.dependencies)
    .find((dependency) => dependency.module === "@gramstock/shared/ids");
  expect(resolved?.resolved).toBe("shared/src/ids.ts");
});
