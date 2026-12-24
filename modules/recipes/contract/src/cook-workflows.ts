// Cooking and undoing a cook span stock and recipes, so they are workflows of the host (ERD section 12), not
// operations of this module. The module's HTTP routes for them call whatever the host gives here.
import type { RequestContext } from "@gramstock/shared/request-context";
import type { CookIdInput, CookRequest } from "./inputs.ts";
import type { CookRecord } from "./records.ts";

export interface CookWorkflows {
  /** F8: takes from stock, records the cook and keeps the leftovers. Sending the same request again finishes it, or changes nothing. */
  cook(context: RequestContext, input: CookRequest): Promise<CookRecord>;
  /** F8a: puts stock back and marks the cook undone, or refuses with the reason. */
  undo(context: RequestContext, input: CookIdInput): Promise<CookRecord>;
}
