// The planner HTTP API (ERD section 3): one oRPC contract, written before the code, mounted by the host under
// `/planner`. Every refusal is a `PlannerError` in the error's `data`, with the HTTP status of its kind.
import { oc } from "@orpc/contract";
import { z } from "zod";
import { ListEventsInput } from "@gramstock/shared/events";
import type { PlannerError } from "./errors.ts";
import { PlannerError as PlannerErrorSchema } from "./errors.ts";
import { PlannerEvent } from "./events.ts";
import { refusalNameOf as recipesRefusalNameOf } from "@gramstock/recipes-contract/routes";
import { FilledTemplateWire } from "@gramstock/recipes-contract/wire";
import { AddBowlInput, EatInput, EatPlan, EatPlanInput, UndoEatCheck } from "./meal-workflows.ts";
import { AddEntryInput, CorrectEntryInput, EntryIdInput, GetWeekInput, ListBatchesInput, PreviewPortionsInput, SetSlotSharesInput, SettingsView, SkipInput, SlotShares, SetUsualPortionInput, SlotsView, SuggestBowlInput, UpdateEntryInput, UpdateSettingsInput, UpdateSlotsInput } from "./inputs.ts";
import { BatchOptionWire, PortionPreviewWire, UsualPortionWire, WeekNutritionViewWire, WeekViewWire } from "./wire.ts";

/** The version of the planner API and events (semantic versioning; a breaking change needs a new major version). */
export const PLANNER_CONTRACT_VERSION = "0.18.0";

/** The named refusals of the HTTP API, each carrying a `PlannerError`. */
export const plannerRefusals = {
  BAD_REQUEST: { status: 400, data: PlannerErrorSchema },
  FORBIDDEN: { status: 403, data: PlannerErrorSchema },
  NOT_FOUND: { status: 404, data: PlannerErrorSchema },
  CONFLICT: { status: 409, data: PlannerErrorSchema },
  REFUSED: { status: 422, data: PlannerErrorSchema },
} as const;

/** Which named refusal carries a `PlannerError`. A new code fails to compile until it is placed. */
export function refusalNameOf(error: PlannerError): keyof typeof plannerRefusals {
  switch (error.code) {
    case "invalid_input":
      return "BAD_REQUEST";
    case "permission_denied":
    case "owner_only":
    case "nutrition_off":
      return "FORBIDDEN";
    case "not_set_up":
    case "slot_not_found":
    case "entry_not_found":
    case "person_not_found":
    case "recipe_not_found":
    case "food_not_found":
    case "batch_not_found":
      return "NOT_FOUND";
    case "id_in_use":
    case "changed_since_read":
    case "stock_changed":
    case "meal_unfinished":
      return "CONFLICT";
    case "batch_not_earlier":
    case "batch_in_use":
    case "wrong_meal":
    case "batch_not_cooked":
    case "past_date":
    case "undo_blocked":
    case "entry_done":
    case "day_past":
    case "day_not_past":
    case "has_meal":
      return "REFUSED";
    case "recipes_refused":
      return recipesRefusalNameOf(error.refusal);
  }
}

const procedure = oc.errors(plannerRefusals);
const tags = ["planner"];

export const plannerContract = {
  getSlots: procedure.route({ method: "GET", path: "/slots", tags, summary: "The meal slots, in order (F1)." }).output(SlotsView),
  updateSlots: procedure
    .route({ method: "PUT", path: "/slots", tags, summary: "Save the slots whole. Refused with changed_since_read if they changed after expected_updated_at." })
    .input(UpdateSlotsInput)
    .output(SlotsView),
  getSlotShares: procedure.route({ method: "GET", path: "/slot-shares", tags, summary: "Your share of each meal slot (F3a). Refused with nutrition_off." }).output(SlotShares),
  setSlotShares: procedure
    .route({ method: "PUT", path: "/slot-shares", tags, summary: "Save your shares whole, adding up to 100, or none. Refused with changed_since_read if they changed after expected_updated_at." })
    .input(SetSlotSharesInput)
    .output(SlotShares),
  skipMeal: procedure.route({ method: "POST", path: "/skips", tags, summary: "Mark a slot of a day as eaten but not logged (F2a). A past day is corrected (F10a). The host's workflow: repeat-safe." }).input(SkipInput).output(z.void()),
  undoSkip: procedure.route({ method: "POST", path: "/skips/undo", tags, summary: "Take a skip away (F2a), on a past day too (F10a). The host's workflow: repeat-safe." }).input(SkipInput).output(z.void()),
  getSettings: procedure.route({ method: "GET", path: "/settings", tags, summary: "The first day of the week (L4)." }).output(SettingsView),
  updateSettings: procedure.route({ method: "PUT", path: "/settings", tags, summary: "Change the first day of the week." }).input(UpdateSettingsInput).output(SettingsView),
  listUsualPortions: procedure.route({ method: "GET", path: "/usual-portions", tags, summary: "Everyone's usual portion (F3)." }).output(z.array(UsualPortionWire)),
  setUsualPortion: procedure
    .route({ method: "PUT", path: "/usual-portions/{person_id}", tags, summary: "Set or clear a person's usual portion (F3)." })
    .input(SetUsualPortionInput)
    .output(UsualPortionWire),
  getWeek: procedure.route({ method: "GET", path: "/week", tags, summary: "The week holding a day, today's if none is given, with what stock can't cover (F1, F9)." }).input(GetWeekInput).output(WeekViewWire),
  getWeekNutrition: procedure
    .route({ method: "GET", path: "/week/nutrition", tags, summary: "That week's days and totals against targets, for each person with nutrition on (F6). Refused with nutrition_off." })
    .input(GetWeekInput)
    .output(WeekNutritionViewWire),
  listBatches: procedure.route({ method: "GET", path: "/batches", tags, summary: "The planned batches a meal can eat from (F5)." }).input(ListBatchesInput).output(z.array(BatchOptionWire)),
  previewPortions: procedure
    .route({ method: "POST", path: "/portions/preview", tags, summary: "What each person's portion of a meal being added or changed would be (F3). Changes nothing; sent as POST because it holds lists." })
    .input(PreviewPortionsInput)
    .output(PortionPreviewWire),
  addEntry: procedure.route({ method: "POST", path: "/entries", tags, summary: "Add a meal (F1, F2). Repeat-safe: the caller chooses the ID." }).input(AddEntryInput).output(z.void()),
  suggestBowl: procedure
    .route({ method: "POST", path: "/bowls/suggestion", tags, summary: "A template filled for a meal from what the meals before it leave in the house (F14). Changes nothing; sent as POST because it holds a list." })
    .input(SuggestBowlInput)
    .output(FilledTemplateWire),
  addBowl: procedure
    .route({ method: "POST", path: "/bowls", tags, summary: "Add a meal from a template, with a recipe of its own (F14). The host's workflow: repeat-safe by id." })
    .input(AddBowlInput)
    .output(z.void()),
  updateEntry: procedure
    .route({ method: "PUT", path: "/entries/{id}", tags, summary: "Change who eats a meal and how much. Refused with changed_since_read if it changed after expected_updated_at." })
    .input(UpdateEntryInput)
    .output(z.void()),
  removeEntry: procedure.route({ method: "DELETE", path: "/entries/{id}", tags, summary: "Take a meal off the plan, and delete the recipe of one from a template (F14). Repeat-safe." }).input(EntryIdInput).output(z.void()),
  addPastEntry: procedure
    .route({ method: "POST", path: "/past-entries", tags, summary: "Add a meal to a day gone by (F10a). No stock moves. The host's workflow: repeat-safe by id." })
    .input(AddEntryInput)
    .output(z.void()),
  correctEntry: procedure
    .route({ method: "PUT", path: "/past-entries/{id}", tags, summary: "Change who ate a meal of a day gone by and how much (F10a). No stock moves. Refused with changed_since_read if it changed after expected_updated_at." })
    .input(CorrectEntryInput)
    .output(z.void()),
  removePastEntry: procedure.route({ method: "DELETE", path: "/past-entries/{id}", tags, summary: "Take a meal off a day gone by, cooked or not (F10a). No stock moves. Repeat-safe." }).input(EntryIdInput).output(z.void()),
  planEat: procedure
    .route({ method: "GET", path: "/entries/{id}/eat-plan", tags, summary: "What eating a meal of leftovers or a food would take from stock. Changes nothing." })
    .input(EatPlanInput)
    .output(EatPlan),
  eat: procedure.route({ method: "POST", path: "/entries/{id}/eat", tags, summary: "Take the meal from stock and mark it eaten (F8). The host's workflow: repeat-safe by eaten_id." }).input(EatInput).output(z.void()),
  checkUndoEat: procedure.route({ method: "GET", path: "/entries/{id}/eat/undo", tags, summary: "Why eating can't be undone, if it can't (F8a)." }).input(EntryIdInput).output(UndoEatCheck),
  undoEat: procedure.route({ method: "POST", path: "/entries/{id}/eat/undo", tags, summary: "Put stock back and return the meal to planned (F8a). Repeat-safe." }).input(EntryIdInput).output(z.void()),
  listEvents: procedure
    .route({ method: "GET", path: "/events", tags, summary: "The events after one, oldest first (ERD section 12)." })
    .input(ListEventsInput)
    .output(z.array(PlannerEvent)),
};
