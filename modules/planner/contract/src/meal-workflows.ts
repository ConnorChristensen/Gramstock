// Eating a planned meal, and undoing that, change stock and the plan together, so they are workflows of the host
// (ERD section 12), not operations of this module. The module's HTTP routes for them call whatever the host gives
// here. Cooking a planned meal is recipes' cook with the meal named in it.
import { z } from "zod";
import { LocalDate } from "@gramstock/shared/dates";
import { CookId, FoodId, PackageId, PlanEntryId } from "@gramstock/shared/ids";
import type { RequestContext } from "@gramstock/shared/request-context";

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
      past: z.enum(["expired", "overdue", "unknown_type"]).nullable(),
      date: LocalDate.nullable(),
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

export interface MealWorkflows {
  /** Writes nothing. */
  planEat(context: RequestContext, input: EatPlanInput): Promise<EatPlan>;
  /** F8: takes the meal's grams from stock and marks it eaten. Repeat-safe by `eaten_id`. */
  eat(context: RequestContext, input: EatInput): Promise<void>;
  checkUndoEat(context: RequestContext, input: { id: PlanEntryId }): Promise<UndoEatCheck>;
  /** F8a: puts stock back and returns the meal to planned, or refuses. Repeat-safe. */
  undoEat(context: RequestContext, input: { id: PlanEntryId }): Promise<void>;
}
