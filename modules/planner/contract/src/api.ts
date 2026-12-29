// The planner operations as other code sees them (ERD section 3). The module implements it (`createPlanner` in
// `src/`). Every operation takes the request context. Reads need `planner:read`, writes `planner:write`; only an
// organiser (the `owner` role) changes the slots, the week start and usual portions.
import type { LocalDate } from "@gramstock/shared/dates";
import type { ListEventsInput } from "@gramstock/shared/events";
import type { RequestContext } from "@gramstock/shared/request-context";
import type { CookId, RecipeId } from "@gramstock/shared/ids";
import type { FilledTemplate } from "@gramstock/recipes-contract/inputs";
import type { PlannerEvent } from "./events.ts";
import type {
  AddEntryInput,
  BatchOption,
  CorrectEntryInput,
  CookedAsInput,
  CookedMealInput,
  EatenMealInput,
  EntryIdInput,
  GetWeekInput,
  ListBatchesInput,
  MealFood,
  MealPlace,
  PortionPreview,
  PreviewPortionsInput,
  SettledPortion,
  SettingsView,
  SetSlotSharesInput,
  SetUsualPortionInput,
  SkipInput,
  SlotShares,
  SlotsView,
  SuggestBowlInput,
  UpdateEntryInput,
  UpdateSettingsInput,
  UpdateSlotsInput,
  UsualPortion,
  WeekNutritionView,
  WeekView,
  CooksToComeInput, DayInput, DayToSave } from "./inputs.ts";

export interface Planner {
  /** F1: the meal slots not removed, in order. */
  getSlots(context: RequestContext): Promise<SlotsView>;
  updateSlots(context: RequestContext, input: UpdateSlotsInput): Promise<SlotsView>;
  /** F3a: the asking person's shares of the slots. */
  getSlotShares(context: RequestContext): Promise<SlotShares>;
  setSlotShares(context: RequestContext, input: SetSlotSharesInput): Promise<SlotShares>;
  /** F2a: who eats a meal without logging it, on any day. Repeat-safe. */
  skipMeal(context: RequestContext, input: SkipInput): Promise<void>;
  undoSkip(context: RequestContext, input: SkipInput): Promise<void>;
  /** F10a: adds a meal to a day gone by. Repeat-safe by ID. Like the two after it, it touches no stock. */
  addPastEntry(context: RequestContext, input: AddEntryInput): Promise<void>;
  /** F10a: who ate a meal of a day gone by, cooked or not, and how much. */
  correctEntry(context: RequestContext, input: CorrectEntryInput): Promise<void>;
  /** F10a: takes a meal off a day gone by, cooked or not. One that isn't there is no error. */
  removePastEntry(context: RequestContext, input: EntryIdInput): Promise<void>;
  /** L4: the first day of the week. */
  getSettings(context: RequestContext): Promise<SettingsView>;
  updateSettings(context: RequestContext, input: UpdateSettingsInput): Promise<SettingsView>;
  /** F3: the usual portion of everyone in the household. */
  listUsualPortions(context: RequestContext): Promise<UsualPortion[]>;
  setUsualPortion(context: RequestContext, input: SetUsualPortionInput): Promise<UsualPortion>;

  /** F1, F4, F9, F10: the week holding a day, with what stock can't cover. */
  getWeek(context: RequestContext, input: GetWeekInput): Promise<WeekView>;
  /** F6: that week against each person's targets. Days gone by aren't worked out until they are saved (F10). */
  getWeekNutrition(context: RequestContext, input: GetWeekInput): Promise<WeekNutritionView>;
  /** F5: batches planned in the week before this meal, the newest first, each with the extra no meal is eaten from. */
  listBatches(context: RequestContext, input: ListBatchesInput): Promise<BatchOption[]>;
  /** F14: a template filled for a meal added now to this day and slot, once the meals before it have had their share. Writes nothing. */
  suggestBowl(context: RequestContext, input: SuggestBowlInput): Promise<FilledTemplate>;
  /** F3: what each person's portion of a meal being added or changed would be. Writes nothing. */
  previewPortions(context: RequestContext, input: PreviewPortionsInput): Promise<PortionPreview>;
  /** F1, F2: adds a meal. Repeat-safe. */
  addEntry(context: RequestContext, input: AddEntryInput): Promise<void>;
  /** Who eats a meal and how much. Refused with `changed_since_read` if it changed after `expected_updated_at`. */
  updateEntry(context: RequestContext, input: UpdateEntryInput): Promise<void>;
  /** Takes a meal off the plan. Repeating it changes nothing. A meal from a template leaves its recipe behind: `MealWorkflows.removeMeal` deletes both. */
  removeEntry(context: RequestContext, input: EntryIdInput): Promise<void>;

  // Marking meals cooked and eaten. Stock changes with it, so only the host's workflows call these (ERD section 12);
  // they are not HTTP routes. Each is repeat-safe by the cook's ID or `eaten_id`.

  /** F14: refuses if no meal can be added here for these people. Writes nothing. */
  checkPlace(context: RequestContext, input: MealPlace): Promise<void>;
  /** F15: the same for a day gone by, which `addPastEntry` adds to. */
  checkPastPlace(context: RequestContext, input: MealPlace): Promise<void>;
  /** The recipe a meal cooks, or null: for leftovers, a food, or a meal that isn't there. */
  recipeToCook(context: RequestContext, input: EntryIdInput): Promise<RecipeId | null>;
  /** F8: refuses if the meal can't be marked cooked like this; says what the automatic portions come to now (F3). Writes nothing. */
  checkCooked(context: RequestContext, input: CookedMealInput): Promise<SettledPortion[]>;
  /**
   * F8: marks it cooked, with who ate as its portions. The meals eaten from its batch keep the grams in `settled`,
   * as they are fixed from then on (F3). A meal removed meanwhile is no error.
   */
  markCooked(context: RequestContext, input: CookedMealInput): Promise<void>;
  /** F8a: returns the meal of this cook, if any, to planned. */
  unmarkCooked(context: RequestContext, input: CookedAsInput): Promise<void>;
  /** F8: what eating the meal takes, or null if it already is eaten as this; refuses if it can't be. Writes nothing. */
  planEaten(context: RequestContext, input: EatenMealInput): Promise<MealFood | null>;
  markEaten(context: RequestContext, input: EatenMealInput): Promise<void>;
  /** What an eaten meal was eaten as, or null if it isn't eaten. */
  eatenAs(context: RequestContext, input: EntryIdInput): Promise<CookId | null>;
  /** F8a: returns a meal eaten as this to planned. */
  unmarkEaten(context: RequestContext, input: EatenMealInput): Promise<void>;

  // Days that have ended (F10). Only the host's workflows call these; they are not HTTP routes.

  /** Stores what the day's automatic portions come to, as they are fixed from now on. Repeat-safe. */
  settleDay(context: RequestContext, input: DayInput): Promise<void>;
  /** The day as nutrition saves it. Writes nothing. */
  dayToSave(context: RequestContext, input: DayInput): Promise<DayToSave>;
  /** The day a meal is on, or null if it isn't there. */
  mealDay(context: RequestContext, input: EntryIdInput): Promise<LocalDate | null>;
  cooksToCome(context: RequestContext, input: CooksToComeInput): Promise<CookId[]>;

  /** ERD section 12: the events after `after`, oldest first. */
  listEvents(context: RequestContext, input: ListEventsInput): Promise<PlannerEvent[]>;
}
