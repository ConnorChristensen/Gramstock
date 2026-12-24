// The planner operations as other code sees them (ERD section 3). The module implements it (`createPlanner` in
// `src/`). Every operation takes the request context. Reads need `planner:read`, writes `planner:write`; only an
// organiser (the `owner` role) changes the slots, the week start and usual portions.
import type { ListEventsInput } from "@gramstock/shared/events";
import type { RequestContext } from "@gramstock/shared/request-context";
import type { PlannerEvent } from "./events.ts";
import type {
  AddEntryInput,
  BatchOption,
  EntryIdInput,
  GetWeekInput,
  ListBatchesInput,
  SettingsView,
  SetUsualPortionInput,
  SlotsView,
  UpdateEntryInput,
  UpdateSettingsInput,
  UpdateSlotsInput,
  UsualPortion,
  WeekView,
} from "./inputs.ts";

export interface Planner {
  /** F1: the meal slots not removed, in order. */
  getSlots(context: RequestContext): Promise<SlotsView>;
  updateSlots(context: RequestContext, input: UpdateSlotsInput): Promise<SlotsView>;
  /** L4: the first day of the week. */
  getSettings(context: RequestContext): Promise<SettingsView>;
  updateSettings(context: RequestContext, input: UpdateSettingsInput): Promise<SettingsView>;
  /** F3: the usual portion of everyone in the household. */
  listUsualPortions(context: RequestContext): Promise<UsualPortion[]>;
  setUsualPortion(context: RequestContext, input: SetUsualPortionInput): Promise<UsualPortion>;

  /** F1, F4, F9, F10: the week holding a day, with what stock can't cover. */
  getWeek(context: RequestContext, input: GetWeekInput): Promise<WeekView>;
  /** F5: batches planned in the week before this meal, the newest first, each with the extra no meal is eaten from. */
  listBatches(context: RequestContext, input: ListBatchesInput): Promise<BatchOption[]>;
  /** F1, F2: adds a meal. Repeat-safe. */
  addEntry(context: RequestContext, input: AddEntryInput): Promise<void>;
  /** Who eats a meal and how much. Refused with `changed_since_read` if it changed after `expected_updated_at`. */
  updateEntry(context: RequestContext, input: UpdateEntryInput): Promise<void>;
  /** Takes a meal off the plan. Repeating it changes nothing. */
  removeEntry(context: RequestContext, input: EntryIdInput): Promise<void>;

  /** ERD section 12: the events after `after`, oldest first. */
  listEvents(context: RequestContext, input: ListEventsInput): Promise<PlannerEvent[]>;
}
