// The public entry of @gramstock/shared: everything every module may use (IDs, units, dates,
// ranges, the inheritance rule, the request context, text folding) is exported from here.
// Must not use Bun- or Node-only APIs.
export { createUuidv7Generator, uuidv7 } from "./uuid.ts";
export type { IdSource } from "./uuid.ts";
export { EventId, FoodId, HouseholdId, MovementId, newId, PackageId, PersonId, UserId } from "./ids.ts";
