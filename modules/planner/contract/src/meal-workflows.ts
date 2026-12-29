// Eating a planned meal, undoing that, planning or removing a meal from a template and correcting a past day (F10a)
// change more than the plan, so they are workflows of the host
// (ERD section 12), not operations of this module. The module's HTTP routes for them call whatever the host gives
// here. Cooking a planned meal is recipes' cook with the meal named in it.
import { z } from "zod";
import { LocalDate } from "@gramstock/shared/dates";
import { CookId, FoodId, PackageId, PersonId, PlanEntryId } from "@gramstock/shared/ids";
import { PrepareBowlInput } from "@gramstock/recipes-contract/inputs";
import type { RequestContext } from "@gramstock/shared/request-context";
import { MealPlace } from "./inputs.ts";
import type { AddEntryInput, CorrectEntryInput, SkipInput } from "./inputs.ts";

/** The most packages one meal can be taken from, or be told to leave. */
const packages = z.array(PackageId).max(2_000).default([]);

export const EatPlanInput = z.object({
  id: PlanEntryId,
  /** D7a: packages the person won't use, as they are past their date. */
  without: packages,
});
export type EatPlanInput = z.input<typeof EatPlanInput>;

/** What eating a meal would take from stock. */
export const EatPlan = z.object({
  packages: z.array(
    z.object({
      package_id: PackageId,
      product_id: FoodId,
      /** In g or ml. */
      amount: z.number(),
      /** D7a: set when it is past its date: the person is asked before it is used. */
      past: z.enum(["expired", "overdue"]).nullable(),
      date: LocalDate.nullable(),
      /** C11: whether that date was worked out (`default`) or read from the package. */
      date_origin: z.enum(["default", "printed"]),
    }),
  ),
});
export type EatPlan = z.infer<typeof EatPlan>;

export const EatInput = z.object({
  id: PlanEntryId,
  /** The caller's new ID: stock takes under it, so sending it twice eats once. */
  eaten_id: CookId,
  without: packages,
  /** D7a: the packages past their date that the person said to use. */
  past_date_ok: packages,
});
export type EatInput = z.input<typeof EatInput>;

/** F8a: whether eating can be undone; if not, the food whose package is gone. */
export const UndoEatCheck = z.object({ blocked: z.object({ product_id: FoodId }).nullable() });
export type UndoEatCheck = z.infer<typeof UndoEatCheck>;

/** F14: a meal from a template, as the person settled on it. The caller chooses the IDs, so sending it twice plans it once. */
export const AddBowlInput = MealPlace.extend({
  id: PlanEntryId,
  ...PrepareBowlInput.pick({ recipe_id: true, output_food_id: true, template_id: true, template_updated_at: true, parts: true }).shape,
  /** F3: those of the people whose portion is automatic or was typed; everyone else gets the template's amounts. */
  portions: z.array(z.object({ person_id: PersonId, grams: z.number().positive(), origin: z.enum(["auto", "manual"]) })).max(100).default([]),
});
export type AddBowlInput = z.input<typeof AddBowlInput>;

export interface MealWorkflows {
  /** F14: makes the bowl's recipe and dish and adds the meal. Repeat-safe by `id`. */
  addBowl(context: RequestContext, input: AddBowlInput): Promise<void>;
  /** Takes a meal off the plan, with the recipe and dish of one from a template (F14). Repeat-safe. */
  removeMeal(context: RequestContext, input: { id: PlanEntryId }): Promise<void>;
  /** Writes nothing. */
  planEat(context: RequestContext, input: EatPlanInput): Promise<EatPlan>;
  /** F8: takes the meal's grams from stock and marks it eaten. Repeat-safe by `eaten_id`. */
  eat(context: RequestContext, input: EatInput): Promise<void>;
  /** F10a: adds a meal to a day gone by, here and in what was saved of the day. Repeat-safe by ID. No stock moves. */
  addPastMeal(context: RequestContext, input: AddEntryInput): Promise<void>;
  /** F10a: changes who ate a meal of a day gone by, and how much. Repeat-safe. */
  correctMeal(context: RequestContext, input: CorrectEntryInput): Promise<void>;
  /** F10a: takes a meal off a day gone by, with the recipe of one from a template. Repeat-safe. */
  removePastMeal(context: RequestContext, input: { id: PlanEntryId }): Promise<void>;
  /** F2a, F10a: skips a meal, or takes the skip away, correcting the day if it has passed. Repeat-safe. */
  skipMeal(context: RequestContext, input: SkipInput): Promise<void>;
  undoSkip(context: RequestContext, input: SkipInput): Promise<void>;
  checkUndoEat(context: RequestContext, input: { id: PlanEntryId }): Promise<UndoEatCheck>;
  /** F8a: puts stock back and returns the meal to planned, or refuses. Repeat-safe. */
  undoEat(context: RequestContext, input: { id: PlanEntryId }): Promise<void>;
}
