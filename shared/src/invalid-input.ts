// Reading why an input was refused, as a code (ERD section 13, rule 1). A framework that validates an
// input against a Zod schema reports the failed fields as issues; this turns the first into the field's
// path and the schema's own code, the same `{ field, reason }` every module's `invalid_input` refusal
// carries. The issue's message is an English sentence and never leaves the server, except where a
// shared check names its own code in its message (dates, locales, amounts).
import { z } from "zod";

const Issue = z.object({
  code: z.string(),
  message: z.string(),
  path: z.array(z.union([z.string(), z.number(), z.symbol()])),
});

const Failure = z.object({ issues: z.array(Issue).min(1) });

/** Why an input failed: the path of the first bad field and a code. Null if `failure` isn't a list of Zod issues. */
export function invalidInputOf(failure: unknown): { field: string; reason: string } | null {
  const parsed = Failure.safeParse(failure);
  if (!parsed.success) {
    return null;
  }
  const [issue] = parsed.data.issues;
  if (issue === undefined) {
    return null;
  }
  return {
    field: issue.path.map(String).join("."),
    reason: issue.code === "custom" ? issue.message : issue.code,
  };
}
