// Small helpers: refusing with a code, parsing inputs and checking permissions.
import type { z } from "zod";
import { AiFailure } from "@gramstock/ai-contract/errors";
import type { AiError } from "@gramstock/ai-contract/errors";
import { timestampFromMillis, timestampToMillis } from "@gramstock/shared/dates";
import type { Timestamp } from "@gramstock/shared/dates";
import { hasPermission } from "@gramstock/shared/request-context";
import type { Permission, RequestContext } from "@gramstock/shared/request-context";

export function fail(error: AiError): never {
  throw new AiFailure(error);
}

export function parseInput<Schema extends z.ZodType>(schema: Schema, input: unknown): z.output<Schema> {
  const result = schema.safeParse(input);
  if (result.success) {
    return result.data;
  }
  const issue = result.error.issues[0];
  if (issue === undefined) {
    return fail({ code: "invalid_input", field: "", reason: "invalid" });
  }
  return fail({ code: "invalid_input", field: issue.path.map(String).join("."), reason: issue.code === "custom" ? issue.message : issue.code });
}

export function requirePermission(context: RequestContext, permission: Permission): void {
  if (!hasPermission(context, permission)) {
    fail({ code: "permission_denied", permission });
  }
}

/** The person's context without any right to write: what AI reads with can change nothing (ERD section 12). */
export function readOnly(context: RequestContext): RequestContext {
  return { ...context, permissions: context.permissions.filter((permission) => permission.endsWith(":read")) };
}

/** The `updated_at` for a change made at `now`: always strictly later than the last (ERD rule 6.12). */
export function nextVersion(now: Timestamp, previous: Timestamp): Timestamp {
  const later = timestampToMillis(previous) + 1;
  return timestampToMillis(now) >= later ? now : timestampFromMillis(later);
}
