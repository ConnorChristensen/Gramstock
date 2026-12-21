// Tests of reading an input refusal as a field and a code.
import { expect, test } from "bun:test";
import { z } from "zod";
import { invalidInputOf } from "../src/invalid-input.ts";
import { LocalDate } from "../src/dates.ts";

function issuesOf(schema: z.ZodType, input: unknown): unknown {
  const result = schema.safeParse(input);
  return result.success ? null : { issues: result.error.issues };
}

test("a failed field is named by its path and the schema's code", () => {
  const schema = z.object({ parents: z.array(z.object({ id: z.uuid() })) });
  expect(invalidInputOf(issuesOf(schema, { parents: [{ id: "x" }] }))).toEqual({ field: "parents.0.id", reason: "invalid_format" });
  expect(invalidInputOf(issuesOf(z.object({ name: z.string().min(1) }), { name: "" }))).toEqual({ field: "name", reason: "too_small" });
});

test("a check that names its own code in its message gives that code", () => {
  expect(invalidInputOf(issuesOf(z.object({ date: LocalDate }), { date: "1200-13-45" }))?.field).toBe("date");
  const refined = z.object({ ids: z.array(z.string()).refine((ids) => ids.length > 1, "too_few") });
  expect(invalidInputOf(issuesOf(refined, { ids: ["a"] }))).toEqual({ field: "ids", reason: "too_few" });
});

test("only the first issue is reported", () => {
  const schema = z.object({ a: z.string(), b: z.string() });
  expect(invalidInputOf(issuesOf(schema, {}))?.field).toBe("a");
});

test("something that isn't a list of Zod issues gives null", () => {
  for (const other of [null, undefined, "text", {}, { issues: [] }, { issues: ["x"] }, new Error("x")]) {
    expect(invalidInputOf(other)).toBeNull();
  }
});
