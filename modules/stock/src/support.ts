// Small helpers stock's operations share: refusing with a code, parsing inputs, checking permissions,
// stamping rows with a version that always moves forward, and the household's "today".
import type { z } from "zod";
import { StockFailure } from "@gramstock/stock-contract/errors";
import type { StockError } from "@gramstock/stock-contract/errors";
import { localDateOf, timestampFromMillis, timestampToMillis } from "@gramstock/shared/dates";
import type { LocalDate, Timestamp } from "@gramstock/shared/dates";
import { hasPermission } from "@gramstock/shared/request-context";
import type { Permission, RequestContext } from "@gramstock/shared/request-context";

/** Refuses the call with one of stock's codes. */
export function fail(error: StockError): never {
  throw new StockFailure(error);
}

/** Validates an input where it arrives (ERD section 11). A bad field is refused with its path and the schema's code, never fixed up. */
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
    // A custom check names its own code in its message (shared/ does this for dates, locales and amounts).
    reason: issue.code === "custom" ? issue.message : issue.code,
  });
}

/** Refuses unless the context grants the permission. */
export function requirePermission(context: RequestContext, permission: Permission): void {
  if (!hasPermission(context, permission)) {
    fail({ code: "permission_denied", permission });
  }
}

/**
 * The `updated_at` for a change made at `now` to a row last changed at `previous`. If both fall in the
 * same millisecond the new one is a millisecond later, so "changed since read" (ERD rule 6.13) can
 * never miss a change.
 */
export function nextVersion(now: Timestamp, previous: Timestamp): Timestamp {
  const later = timestampToMillis(previous) + 1;
  return timestampToMillis(now) >= later ? now : timestampFromMillis(later);
}

/** What day it is for the household at `now`: the date every "today" in stock is built from. */
export function todayFor(context: RequestContext, now: Timestamp): LocalDate {
  return localDateOf(now, context.time_zone);
}
