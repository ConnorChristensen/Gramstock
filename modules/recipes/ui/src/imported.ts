// K7: a recipe read and converted for the form to open with. Whoever reads it (the AI helpers, through the shell)
// hands it over in this shape.
import type { Measure } from "@gramstock/shared/amounts/shared";
import type { FoodId } from "@gramstock/shared/ids";
import type { OriginalUnit, RecipeType } from "@gramstock/recipes-contract/records";

export interface ImportedRecipe {
  readonly name: string;
  readonly type: RecipeType;
  readonly no_cooking: boolean;
  readonly finished_weight_g: number | null;
  /** `original` is null where the step wasn't changed. */
  readonly steps: readonly { readonly text: string; readonly original: string | null }[];
  readonly ingredients: readonly {
    /** The place of its step, from 0. */
    readonly step: number;
    readonly food: { readonly kind: "existing"; readonly food_id: FoodId } | { readonly kind: "new"; readonly name: string; readonly measure: Measure };
    readonly amount: number | null;
    readonly original: string;
    readonly original_amount: number | null;
    readonly original_unit: OriginalUnit | null;
    readonly note: string | null;
    readonly optional: boolean;
  }[];
}
