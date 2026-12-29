// The recipes module's refusals as codes with typed parameters (ERD section 13, rule 1): a Zod discriminated
// union, so a UI `switch` that misses a new code fails to compile. No English sentences cross the contract.
import { z } from "zod";
import { Timestamp } from "@gramstock/shared/dates";
import { CookId, FoodId, RecipeId, RecipeIngredientId, RecipeStepId, RecipeTemplateId, RecipeTemplatePartId } from "@gramstock/shared/ids";
import { StockError } from "@gramstock/stock-contract/errors";
import { Permission } from "@gramstock/shared/request-context";
import { LoopPath, PasteProblem } from "./inputs.ts";

/** Why an amount was refused; the same codes as `AmountErrorCode` in shared/. */
export const AmountReason = z.enum(["not_a_number", "negative_amount", "too_many_decimals", "amount_too_large"]);

export const RecipesError = z.discriminatedUnion("code", [
  /** The caller's context lacks the permission. */
  z.object({ code: z.literal("permission_denied"), permission: Permission }),
  /** An input failed its schema or a rule about one field: `field` is its path ("name", "ingredients.0.amount"). */
  z.object({ code: z.literal("invalid_input"), field: z.string(), reason: z.string() }),
  /** An amount field was refused. */
  z.object({ code: z.literal("invalid_amount"), field: z.string(), reason: AmountReason }),
  z.object({ code: z.literal("recipe_not_found"), recipe_id: RecipeId }),
  /** The recipe was deleted: it can be read but not changed. */
  z.object({ code: z.literal("recipe_archived"), recipe_id: RecipeId }),
  /** F14: the recipe belongs to one planned meal, so it is not changed or deleted by itself. */
  z.object({ code: z.literal("recipe_of_meal"), recipe_id: RecipeId }),
  /** The ID already belongs to something else (a repeat of the same request is fine). */
  z.object({ code: z.literal("id_in_use"), id: z.union([RecipeId, FoodId, RecipeStepId, RecipeIngredientId, CookId, RecipeTemplateId, RecipeTemplatePartId]) }),
  z.object({ code: z.literal("food_not_found"), food_id: FoodId }),
  /** An ingredient, the dish, or a food or category of a template was deleted from the food list. */
  z.object({ code: z.literal("food_archived"), food_id: FoodId }),
  /** A recipe has at least one step. */
  z.object({ code: z.literal("no_steps") }),
  /** An ingredient names a step that wasn't sent. */
  z.object({ code: z.literal("unknown_step"), ingredient_id: RecipeIngredientId, step_id: RecipeStepId }),
  /** E5: the recipe would use itself, through other recipes or categories. */
  z.object({ code: z.literal("recipe_loop"), path: LoopPath }),
  /** E3: a "no cooking" recipe's finished weight is the ingredient sum, so none can be saved on it. */
  z.object({ code: z.literal("no_cooking_has_no_finished_weight") }),
  /** E9a: a pasted recipe with a line that lacks a food or an amount can't be cooked yet; `ingredient_ids` are those lines. */
  z.object({ code: z.literal("not_converted"), recipe_id: RecipeId, ingredient_ids: z.array(RecipeIngredientId) }),
  /** E9a: the pasted text can't be saved as it is. */
  z.object({ code: z.literal("paste_refused"), problem: PasteProblem }),
  /** E7: there is no finished weight to scale from. */
  z.object({ code: z.literal("no_finished_weight"), recipe_id: RecipeId }),
  /** F8: stock refused, or would refuse, a part of the cook or its undo: its own code says why. */
  z.object({ code: z.literal("stock_refused"), refusal: StockError }),
  z.object({ code: z.literal("cook_not_found"), cook_id: CookId }),
  /** The cook is still being saved: the host is finishing it. */
  z.object({ code: z.literal("cook_unfinished"), cook_id: CookId }),
  /** The meal can't be marked cooked or added like this: `reason` is the planner's refusal. */
  z.object({ code: z.literal("meal_refused"), reason: z.enum(["entry_not_found", "entry_done", "wrong_meal", "person_not_found", "slot_not_found", "day_past", "day_too_old", "entry_exists"]) }),
  /** More was said to be eaten than was made. */
  z.object({ code: z.literal("eaten_more_than_made") }),
  /** Leftovers were left out though some are left, or sent though none are. */
  z.object({ code: z.literal("leftovers_mismatch") }),
  /** E2: the recipe's finished weight is no longer estimated, so it isn't overwritten by a cook. */
  z.object({ code: z.literal("finished_weight_known"), recipe_id: RecipeId }),
  /** Rule 6.12: the recipe changed after the caller read it; `current_updated_at` is its version now. */
  z.object({ code: z.literal("changed_since_read"), recipe_id: RecipeId, current_updated_at: Timestamp }),
  z.object({ code: z.literal("template_not_found"), template_id: RecipeTemplateId }),
  /** The template was deleted: it can be read but not changed. */
  z.object({ code: z.literal("template_archived"), template_id: RecipeTemplateId }),
  /** E12: a template has at least one part. */
  z.object({ code: z.literal("no_parts") }),
  /** E12: a part allows no food, or fewer than a bowl must have. */
  z.object({ code: z.literal("too_few_choices"), part_id: RecipeTemplatePartId, min_count: z.int(), choices: z.int() }),
  /** E12: a part names the same food twice. */
  z.object({ code: z.literal("food_twice_in_part"), part_id: RecipeTemplatePartId, food_id: FoodId }),
  /** E12: a part's foods are ticked from a food that is a product. */
  z.object({ code: z.literal("not_a_category"), food_id: FoodId }),
  /** E12: a tick that isn't inside its row's category. */
  z.object({ code: z.literal("not_in_category"), part_id: RecipeTemplatePartId, food_id: FoodId, category_id: FoodId }),
  /** E12: a category that holds categories needs at least one tick. */
  z.object({ code: z.literal("nothing_ticked"), part_id: RecipeTemplatePartId, category_id: FoodId }),
  /** Rule 6.12, for a template. */
  z.object({ code: z.literal("template_changed_since_read"), template_id: RecipeTemplateId, current_updated_at: Timestamp }),
]);
export type RecipesError = z.infer<typeof RecipesError>;

/** What the recipes module throws: one `RecipesError`. */
export class RecipesFailure extends Error {
  readonly error: RecipesError;
  constructor(error: RecipesError) {
    super(error.code);
    this.name = "RecipesFailure";
    this.error = error;
  }
}
