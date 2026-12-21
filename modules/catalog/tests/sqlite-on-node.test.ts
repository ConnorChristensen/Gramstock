// The catalog's SQLite adapter on Node.js with better-sqlite3 (decisions/architecture.md): starts Node on
// `node/sqlite-storage.node.ts`, which runs the whole storage suite there. Needs Node 22.18 or newer on the
// path, which can run TypeScript by stripping types.
import { expect, test } from "bun:test";
import { join } from "node:path";

test("the storage suite passes on Node.js with better-sqlite3", () => {
  const run = Bun.spawnSync(["node", join(import.meta.dir, "node", "sqlite-storage.node.ts")], { stdout: "pipe", stderr: "pipe" });
  const output = run.stdout.toString();
  expect({ code: run.exitCode, errors: run.stderr.toString() }).toEqual({ code: 0, errors: "" });
  expect(output).toContain(" 0 failed on Node.js ");
  expect(output).toContain("with better-sqlite3");
  // Every test of the suite ran, not none.
  expect(output.split("\n").filter((line) => line.startsWith("pass: ")).length).toBeGreaterThanOrEqual(15);
});
