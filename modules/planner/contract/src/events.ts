// The planner events (ERD section 12): short and without the new state. A receiver that needs more asks the API.
// Written with the change, in the same transaction (`planner_event`), and kept 30 days.
import { z } from "zod";
import { LocalDate } from "@gramstock/shared/dates";
import { EventData, eventSchema } from "@gramstock/shared/events";

export const PlannerEvent = z.discriminatedUnion("type", [
  /** A meal of the day was added, changed or removed. */
  eventSchema("planner", "planner.day.changed", LocalDate, EventData),
  /** Meal slots, the week start or a usual portion. */
  eventSchema("planner", "planner.settings.changed", z.literal("household"), EventData),
]);
export type PlannerEvent = z.infer<typeof PlannerEvent>;

/** What the module says to publish: the type, subject and data. */
export type PlannerEventDraft = Pick<PlannerEvent, "type" | "subject" | "data">;
