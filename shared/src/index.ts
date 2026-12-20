// The public entry of @gramstock/shared: everything every module may use (IDs, units, dates,
// ranges, the inheritance rule, the request context, text folding) is exported from here.
// Must not use Bun- or Node-only APIs.
export { createUuidv7Generator, uuidv7 } from "./uuid.ts";
export type { IdSource } from "./uuid.ts";
export { EventId, FoodId, HouseholdId, MovementId, newId, PackageId, PersonId, UserId } from "./ids.ts";
export {
  addGrams,
  addMillilitres,
  AmountError,
  compareAmounts,
  Grams,
  grams,
  GramsOnTheWire,
  MAX_AMOUNT,
  Measure,
  Millilitres,
  millilitres,
  MillilitresOnTheWire,
  subtractGrams,
  subtractMillilitres,
  TABLESPOON,
  TEASPOON,
  toNumber,
} from "./amounts.ts";
export type { Amount, AmountErrorCode } from "./amounts.ts";
export {
  addDays,
  compareDates,
  DateError,
  earlierDate,
  lastDayOfMonth,
  localDate,
  LocalDate,
  localDateOf,
  Timestamp,
  timestampFromMillis,
  timestampToMillis,
  TimeZone,
} from "./dates.ts";
export type { DateErrorCode } from "./dates.ts";
export { exactRange, GramsRange, isExact, isInOrder, MillilitresRange, RANGE_OUT_OF_ORDER } from "./range.ts";
export { InheritanceError, resolveInherited } from "./inheritance.ts";
export type { Ancestor, Candidate, InheritanceErrorCode, Resolved, ResolveInput } from "./inheritance.ts";
export { hasPermission, Locale, ModuleName, Permission, RequestContext, Role } from "./request-context.ts";
export { foldedWords, foldText, normalizeText } from "./text.ts";
