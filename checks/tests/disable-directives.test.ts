// Test of the rule that lint exceptions need a reason: every `oxlint-disable` / `eslint-disable` comment in
// the repo must switch off one named rule for one line and say why after ` -- `. This is how the ban on
// `as` and `any` allows an exception "case by case": the reason is on the line, in review, and
// `bun run lint` reports a directive that no longer suppresses anything.
import { expect, test } from "bun:test";
import { join } from "node:path";

const root = join(import.meta.dir, "..", "..");
const MIN_REASON_LENGTH = 20;

const DIRECTIVE = /^\s*(?:\/\/|\/\*)\s*(?:oxlint|eslint)-disable/;
const ALLOWED = /^\s*\/\/\s*(?:oxlint|eslint)-disable-(?:next-)?line\s+([a-z0-9@/-]+(?:\s*,\s*[a-z0-9@/-]+)*)\s+--\s+(\S.*)$/;

/** What is wrong with a comment line, or null if it is not a directive or is a properly justified one. */
function problemWith(line: string): string | null {
  if (!DIRECTIVE.test(line)) {
    return null;
  }
  const match = ALLOWED.exec(line);
  if (match === null) {
    return "must be `disable-next-line` or `disable-line`, name the rule(s), and give a reason after ` -- `";
  }
  const reason = match[2]?.trim() ?? "";
  return reason.length >= MIN_REASON_LENGTH ? null : `the reason is shorter than ${String(MIN_REASON_LENGTH)} characters`;
}

test("a justified exception for one rule on one line is accepted", () => {
  expect(problemWith("  // oxlint-disable-next-line typescript/consistent-type-assertions -- the schema just proved this shape")).toBeNull();
  expect(problemWith("// eslint-disable-line no-console -- the CLI prints its result for the user to read")).toBeNull();
});

test("an exception without a reason is refused", () => {
  expect(problemWith("// oxlint-disable-next-line typescript/consistent-type-assertions")).not.toBeNull();
  expect(problemWith("// oxlint-disable-next-line typescript/no-explicit-any -- ")).not.toBeNull();
});

test("a reason that is too short is refused", () => {
  expect(problemWith("// oxlint-disable-next-line typescript/no-explicit-any -- it is fine")).not.toBeNull();
});

test("an exception that names no rule, or switches off a whole file or block, is refused", () => {
  expect(problemWith("// oxlint-disable-next-line -- the schema just proved this shape, trust me")).not.toBeNull();
  expect(problemWith("/* oxlint-disable typescript/no-explicit-any */")).not.toBeNull();
  expect(problemWith("// oxlint-disable typescript/no-explicit-any -- this whole file is full of untyped data")).not.toBeNull();
  expect(problemWith("/* eslint-disable */")).not.toBeNull();
});

test("ordinary comments and code are not directives", () => {
  expect(problemWith("// a normal comment")).toBeNull();
  expect(problemWith("const x = 1;")).toBeNull();
});

test("every exception in the repo is justified", async () => {
  const problems: string[] = [];
  for await (const path of new Bun.Glob("**/*.{ts,tsx,cjs,mjs,js}").scan({ cwd: root })) {
    if (path.includes("node_modules/") || path.includes("/generated/") || path.includes("/.next/")) {
      continue;
    }
    const lines = (await Bun.file(join(root, path)).text()).split("\n");
    lines.forEach((line, index) => {
      const problem = problemWith(line);
      if (problem !== null) {
        problems.push(`${path}:${String(index + 1)}: ${problem}`);
      }
    });
  }
  expect(problems).toEqual([]);
});
