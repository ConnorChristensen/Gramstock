// The shopping events (ERD section 12): short and without the new state. A receiver that needs more asks the API.
// Written with the change, in the same transaction (`shopping_event`), and kept 30 days.
import { z } from "zod";
import { EventData, eventSchema } from "@gramstock/shared/events";
import { ShoppingEntryId } from "@gramstock/shared/ids";

export const ShoppingEvent = z.discriminatedUnion("type", [
  /** Added, changed, ticked, unticked or removed: other phones refresh (G1). */
  eventSchema("shopping", "shopping.entry.changed", ShoppingEntryId, EventData),
]);
export type ShoppingEvent = z.infer<typeof ShoppingEvent>;

/** What the module says to publish: the type, subject and data. */
export type ShoppingEventDraft = Pick<ShoppingEvent, "type" | "subject" | "data">;
