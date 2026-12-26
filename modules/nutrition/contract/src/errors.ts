// The nutrition refusals as codes with typed parameters (ERD section 13, rule 1): a Zod discriminated union, so a
// UI `switch` that misses a new code fails to compile. No English sentences cross the contract.
import { z } from "zod";
import { Timestamp } from "@gramstock/shared/dates";
import { FoodId, PersonId, RecipeId, RecipeTemplateId } from "@gramstock/shared/ids";
import { NutrientCode } from "@gramstock/shared/nutrient-code";
import { Permission } from "@gramstock/shared/request-context";

export const NutritionError = z.discriminatedUnion("code", [
  /** The caller's context lacks the permission. */
  z.object({ code: z.literal("permission_denied"), permission: Permission }),
  /** An input failed its schema or a rule about one field: `field` is its path. */
  z.object({ code: z.literal("invalid_input"), field: z.string(), reason: z.string() }),
  /** A4: the person asking has nutrition off, so sees and changes no figures. */
  z.object({ code: z.literal("nutrition_off") }),
  z.object({ code: z.literal("food_not_found"), food_id: FoodId }),
  z.object({ code: z.literal("recipe_not_found"), recipe_id: RecipeId }),
  z.object({ code: z.literal("template_not_found"), template_id: RecipeTemplateId }),
  /** A dish's values are worked out from its recipe, never typed. */
  z.object({ code: z.literal("food_is_dish"), food_id: FoodId }),
  z.object({ code: z.literal("person_not_found"), person_id: PersonId }),
  /** More than 100 g of a food can hold, in the nutrient's unit. */
  z.object({ code: z.literal("value_too_large"), nutrient: NutrientCode, max: z.number() }),
  /** Rule 6.12: what is being saved changed after the caller read it. */
  z.object({ code: z.literal("changed_since_read"), current_updated_at: Timestamp.nullable() }),
]);
export type NutritionError = z.infer<typeof NutritionError>;

/** What the nutrition module throws: one `NutritionError`. */
export class NutritionFailure extends Error {
  readonly error: NutritionError;
  constructor(error: NutritionError) {
    super(error.code);
    this.name = "NutritionFailure";
    this.error = error;
  }
}
