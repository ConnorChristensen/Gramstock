// The identity events (ERD section 12): short and without the new state. A receiver that needs more asks the API.
// Written with the change, in the same transaction (`identity_event`), and kept 30 days.
import { z } from "zod";
import { EventData, eventSchema } from "@gramstock/shared/events";
import { HouseholdId, InviteId, PersonId } from "@gramstock/shared/ids";

export const IdentityEvent = z.discriminatedUnion("type", [
  eventSchema("identity", "identity.household.created", HouseholdId, EventData),
  eventSchema("identity", "identity.household.changed", HouseholdId, EventData),
  eventSchema("identity", "identity.person.created", PersonId, EventData),
  /** A name or colour. */
  eventSchema("identity", "identity.person.changed", PersonId, EventData),
  eventSchema("identity", "identity.person.archived", PersonId, EventData),
  /** A link was made, replaced, used or withdrawn. */
  eventSchema("identity", "identity.invite.changed", InviteId, EventData),
]);
export type IdentityEvent = z.infer<typeof IdentityEvent>;

/** What the module says to publish: the type, subject and data. */
export type IdentityEventDraft = Pick<IdentityEvent, "type" | "subject" | "data">;
