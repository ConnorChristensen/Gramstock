// The nutrition events (ERD section 12): short and without the new state. A receiver that needs more asks the API.
// Written with the change, in the same transaction (`nutrition_event`), and kept 30 days.
import { z } from "zod";
import { EventData, eventSchema } from "@gramstock/shared/events";
import { LocalDate } from "@gramstock/shared/dates";
import { CookId, FoodId, PersonId } from "@gramstock/shared/ids";

export const NutritionEvent = z.discriminatedUnion("type", [
  eventSchema("nutrition", "nutrition.food_values.changed", FoodId, EventData),
  /** The household's answer about a food's group (I3). */
  eventSchema("nutrition", "nutrition.food_group.changed", FoodId, EventData),
  /** A cooked batch's values were saved or deleted (D12, F8a). */
  eventSchema("nutrition", "nutrition.cook_values.changed", CookId, EventData),
  /** A day that ended was saved, or a saved day corrected (F10). */
  eventSchema("nutrition", "nutrition.day.changed", LocalDate, EventData),
  /** Whether the person has nutrition on, their energy unit, targets or percentages. */
  eventSchema("nutrition", "nutrition.settings.changed", PersonId, EventData),
]);
export type NutritionEvent = z.infer<typeof NutritionEvent>;

/** What the module says to publish: the type, subject and data. */
export type NutritionEventDraft = Pick<NutritionEvent, "type" | "subject" | "data">;
