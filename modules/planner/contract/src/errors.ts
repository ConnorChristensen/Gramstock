// The planner's refusals as codes with typed parameters (ERD section 13, rule 1): a Zod discriminated union, so a
// UI `switch` that misses a new code fails to compile. No English sentences cross the contract.
import { z } from "zod";
import { Timestamp } from "@gramstock/shared/dates";
import { FoodId, MealSlotId, PersonId, PlanDishId, PlanEntryId, RecipeId } from "@gramstock/shared/ids";
import { RecipesError } from "@gramstock/recipes-contract/errors";
import { Permission } from "@gramstock/shared/request-context";

export const PlannerError = z.discriminatedUnion("code", [
  /** The caller's context lacks the permission. */
  z.object({ code: z.literal("permission_denied"), permission: Permission }),
  /** Only an organiser (the `owner` role) may change the planner's settings. */
  z.object({ code: z.literal("owner_only") }),
  /** An input failed its schema or a rule about one field: `field` is its path. */
  z.object({ code: z.literal("invalid_input"), field: z.string(), reason: z.string() }),
  /** The planner hasn't been set up. */
  z.object({ code: z.literal("not_set_up") }),
  z.object({ code: z.literal("slot_not_found"), slot_id: MealSlotId }),
  z.object({ code: z.literal("entry_not_found"), entry_id: PlanEntryId }),
  z.object({ code: z.literal("person_not_found"), person_id: PersonId }),
  z.object({ code: z.literal("recipe_not_found"), recipe_id: RecipeId }),
  z.object({ code: z.literal("food_not_found"), food_id: FoodId }),
  z.object({ code: z.literal("batch_not_found"), dish_id: PlanDishId }),
  /** F5: leftovers are eaten after the batch is cooked, not before or in the same slot of the same day. */
  z.object({ code: z.literal("batch_not_earlier"), dish_id: PlanDishId }),
  /** Other meals are eaten from this one's batch: they are removed first. */
  z.object({ code: z.literal("batch_in_use"), entry_ids: z.array(PlanEntryId) }),
  /** F2a: someone with a meal in that slot can't skip it. */
  z.object({ code: z.literal("has_meal"), person_id: PersonId }),
  /** The meal was cooked or eaten: it is undone first. */
  z.object({ code: z.literal("entry_done"), entry_id: PlanEntryId }),
  /** The meal is cooked, not eaten, or the other way round, or cooks another recipe. */
  z.object({ code: z.literal("wrong_meal"), entry_id: PlanEntryId }),
  /** F5: leftovers are eaten once their batch is cooked. */
  z.object({ code: z.literal("batch_not_cooked"), entry_id: PlanEntryId }),
  /** D7a: a package past its date is needed, and the person wasn't asked about it. */
  z.object({ code: z.literal("past_date"), product_id: FoodId }),
  /** The packages changed while the meal was being marked: it is tried again. */
  z.object({ code: z.literal("stock_changed") }),
  /** F8a: a package the meal was taken from has been removed. */
  z.object({ code: z.literal("undo_blocked"), product_id: FoodId }),
  /** The meal is still being saved: the host is finishing it. */
  z.object({ code: z.literal("meal_unfinished"), entry_id: PlanEntryId }),
  /** F14: recipes refused the template or the bowl: its own code says why. */
  z.object({ code: z.literal("recipes_refused"), refusal: RecipesError }),
  /** F10: a past day isn't planned or changed as a day to come is: it is corrected (F10a). */
  z.object({ code: z.literal("day_past") }),
  /** F10a: only a day before today is corrected. */
  z.object({ code: z.literal("day_not_past") }),
  /** A4: the person asking has nutrition off, or nutrition isn't installed. */
  z.object({ code: z.literal("nutrition_off") }),
  /** The ID already belongs to another meal (a repeat of the same request is fine). */
  z.object({ code: z.literal("id_in_use"), id: PlanEntryId }),
  /** Rule 6.12: what is being saved changed after the caller read it. */
  z.object({ code: z.literal("changed_since_read"), current_updated_at: Timestamp.nullable() }),
]);
export type PlannerError = z.infer<typeof PlannerError>;

/** What the planner module throws: one `PlannerError`. */
export class PlannerFailure extends Error {
  readonly error: PlannerError;
  constructor(error: PlannerError) {
    super(error.code);
    this.name = "PlannerFailure";
    this.error = error;
  }
}
