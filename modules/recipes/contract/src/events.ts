// The recipes events (ERD section 12): short and without the new state. A receiver that needs more asks the API.
// Written with the change, in the same transaction (`recipes_event`), and kept 30 days.
import { z } from "zod";
import { EventData, eventSchema } from "@gramstock/shared/events";
import { RecipeId } from "@gramstock/shared/ids";

export const RecipesEvent = z.discriminatedUnion("type", [
  /** A recipe was made, saved or deleted. */
  eventSchema("recipes", "recipes.recipe.changed", RecipeId, EventData),
]);
export type RecipesEvent = z.infer<typeof RecipesEvent>;

/** What the module says to publish: the type, subject and data. */
export type RecipesEventDraft = Pick<RecipesEvent, "type" | "subject" | "data">;
