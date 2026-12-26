// The nutrition events (ERD section 12): short and without the new state. A receiver that needs more asks the API.
// Written with the change, in the same transaction (`nutrition_event`), and kept 30 days.
import { z } from "zod";
import { EventData, eventSchema } from "@gramstock/shared/events";
import { FoodId, PersonId } from "@gramstock/shared/ids";

export const NutritionEvent = z.discriminatedUnion("type", [
  eventSchema("nutrition", "nutrition.food_values.changed", FoodId, EventData),
  /** Whether the person has nutrition on, their energy unit, targets or percentages. */
  eventSchema("nutrition", "nutrition.settings.changed", PersonId, EventData),
]);
export type NutritionEvent = z.infer<typeof NutritionEvent>;

/** What the module says to publish: the type, subject and data. */
export type NutritionEventDraft = Pick<NutritionEvent, "type" | "subject" | "data">;
