// Cooking and undoing a cook span stock and recipes, so they are workflows of the host (ERD section 12), not
// operations of this module. The module's HTTP routes for them call whatever the host gives here.
import type { RequestContext } from "@gramstock/shared/request-context";
import type { CookIdInput, CookRequest, LogMealRequest } from "./inputs.ts";
import type { CookRecord } from "./records.ts";

export interface CookWorkflows {
  /** F8: takes from stock, records the cook and keeps the leftovers. Sending the same request again finishes it, or changes nothing. */
  cook(context: RequestContext, input: CookRequest): Promise<CookRecord>;
  /** F15: makes a meal's own recipe, cooks it and puts it on the plan. Repeat-safe by the cook's ID. */
  logMeal(context: RequestContext, input: LogMealRequest): Promise<CookRecord>;
  /** F8a: puts stock back and marks the cook undone, or refuses with the reason. */
  undo(context: RequestContext, input: CookIdInput): Promise<CookRecord>;
}
