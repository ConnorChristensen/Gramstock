// Small helpers the shopping operations share: refusing with a code, parsing inputs and checking permissions.
import type { z } from "zod";
import { gram } from "@gramstock/shared/amounts/gram";
import { millilitre } from "@gramstock/shared/amounts/millilitre";
import { AmountError } from "@gramstock/shared/amounts/shared";
import type { Measure } from "@gramstock/shared/amounts/shared";
import { timestampFromMillis, timestampToMillis } from "@gramstock/shared/dates";
import type { Timestamp } from "@gramstock/shared/dates";
import { hasPermission } from "@gramstock/shared/request-context";
import type { Permission, RequestContext } from "@gramstock/shared/request-context";
import { ShoppingFailure } from "@gramstock/shopping-contract/errors";
import type { ShoppingError } from "@gramstock/shopping-contract/errors";
import type { EntryAmount } from "@gramstock/shopping-contract/records";

/** Refuses the call with one of the module's codes. */
export function fail(error: ShoppingError): never {
  throw new ShoppingFailure(error);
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
  return fail({ code: "invalid_input", field: issue.path.map(String).join("."), reason: issue.code === "custom" ? issue.message : issue.code });
}

/** Refuses unless the context grants the permission. */
export function requirePermission(context: RequestContext, permission: Permission): void {
  if (!hasPermission(context, permission)) {
    fail({ code: "permission_denied", permission });
  }
}

/** An amount typed for a food, in its measure. Zero, negative, huge and more-than-3-decimals amounts are refused. */
export function amountIn(measure: Measure, value: number): EntryAmount {
  if (value === 0) {
    return fail({ code: "invalid_input", field: "amount", reason: "too_small" });
  }
  try {
    return measure === "g" ? gram.of(value) : millilitre.of(value);
  } catch (error) {
    if (error instanceof AmountError) {
      return fail({ code: "invalid_amount", field: "amount", reason: error.code });
    }
    throw error;
  }
}

/** The `updated_at` for a change made at `now` to a row last changed at `previous`: always strictly later (ERD rule 6.12). */
export function nextVersion(now: Timestamp, previous: Timestamp): Timestamp {
  const later = timestampToMillis(previous) + 1;
  return timestampToMillis(now) >= later ? now : timestampFromMillis(later);
}
