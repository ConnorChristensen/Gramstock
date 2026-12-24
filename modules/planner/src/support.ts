// Small helpers the planner operations share: refusing with a code, parsing inputs, checking permissions, and
// stamping rows with a version that always moves forward.
import type { z } from "zod";
import { PlannerFailure } from "@gramstock/planner-contract/errors";
import type { PlannerError } from "@gramstock/planner-contract/errors";
import { gram } from "@gramstock/shared/amounts/gram";
import type { Grams } from "@gramstock/shared/amounts/gram";
import { AmountError } from "@gramstock/shared/amounts/shared";
import { timestampFromMillis, timestampToMillis } from "@gramstock/shared/dates";
import type { Timestamp } from "@gramstock/shared/dates";
import { hasPermission } from "@gramstock/shared/request-context";
import type { Permission, RequestContext } from "@gramstock/shared/request-context";

/** Refuses the call with one of the module's codes. */
export function fail(error: PlannerError): never {
  throw new PlannerFailure(error);
}

/** Validates an input where it arrives (ERD section 11). A bad field is refused with its path and the schema's code. */
export function parseInput<Schema extends z.ZodType>(schema: Schema, input: unknown): z.output<Schema> {
  const result = schema.safeParse(input);
  if (result.success) {
    return result.data;
  }
  const issue = result.error.issues[0];
  if (issue === undefined) {
    return fail({ code: "invalid_input", field: "", reason: "invalid" });
  }
  return fail({
    code: "invalid_input",
    field: issue.path.map(String).join("."),
    reason: issue.code === "custom" ? issue.message : issue.code,
  });
}

/** Refuses unless the context grants the permission. */
export function requirePermission(context: RequestContext, permission: Permission): void {
  if (!hasPermission(context, permission)) {
    fail({ code: "permission_denied", permission });
  }
}

/** The `updated_at` for a change made at `now` to a row last changed at `previous`: always strictly later (ERD rule 6.12). */
export function nextVersion(now: Timestamp, previous: Timestamp): Timestamp {
  const later = timestampToMillis(previous) + 1;
  return timestampToMillis(now) >= later ? now : timestampFromMillis(later);
}

/** Only an organiser (the `owner` role) may go on. */
export function requireOwner(context: RequestContext): void {
  if (context.role !== "owner") {
    fail({ code: "owner_only" });
  }
}

/** A number from an input as whole thousandths, refused unless it is a valid amount, above 0 unless `zero` is allowed. */
export function amountOf(value: number, field: string, zero = false): Grams {
  try {
    const amount = gram.of(value);
    if (amount === 0 && !zero) {
      return fail({ code: "invalid_input", field, reason: "too_small" });
    }
    return amount;
  } catch (error) {
    if (error instanceof AmountError) {
      return fail({ code: "invalid_input", field, reason: error.code });
    }
    throw error;
  }
}
