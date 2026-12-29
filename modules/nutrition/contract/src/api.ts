// The nutrition operations as other code sees them (ERD section 3). The module implements it (`createNutrition` in
// `src/`). Every operation takes the request context. Reads need `nutrition:read`, writes `nutrition:write`. Every read or
// write of a figure is refused with `nutrition_off` while the person asking has nutrition off (A4).
import type { ListEventsInput } from "@gramstock/shared/events";
import type { RequestContext } from "@gramstock/shared/request-context";
import type { NutritionEvent } from "./events.ts";
import type { CorrectSnapshotInput, DaysToSave, DaysToSaveInput, KeptCooks, SnapshotInput, StartSavingInput, ClearFoodGroupInput, FoodGroupView, GetFoodGroupInput, SetFoodGroupInput, AutoPortions, AutoPortionsInput, CookNutrition, PrepareCookInput, RemoveCookInput, SaveCookInput, FoodNutrition, FoodValues, Gaps, GetFoodNutritionInput, GetFoodValuesInput, GetRecipeNutritionInput, GetTargetsInput, GetTemplateNutritionInput, RecipeNutrition, TemplateNutrition, SetFoodValuesInput, SetTargetsInput, SettingsView, TargetsView, Totals, TotalsInput, Tracking, UpdateSettingsInput } from "./inputs.ts";

export interface Nutrition {
  /** A4, L5: the asking person's own settings. */
  getSettings(context: RequestContext): Promise<SettingsView>;
  /** Refused with `changed_since_read` if they changed after `expected_updated_at`. */
  updateSettings(context: RequestContext, input: UpdateSettingsInput): Promise<SettingsView>;
  /** A4: who in the household has nutrition on. */
  listTracking(context: RequestContext): Promise<Tracking>;

  /** I1: a person's targets on a day. Only of someone with nutrition on (A4). */
  getTargets(context: RequestContext, input: GetTargetsInput): Promise<TargetsView>;
  /** I1: the asking person's own, as a whole. Repeat-safe; refused with `changed_since_read` as `updateSettings` is. */
  setTargets(context: RequestContext, input: SetTargetsInput): Promise<TargetsView>;

  /**
   * F6: each person's days and week against their targets, worked out on each read. People with nutrition off are left
   * out (A4). No HTTP route: the plan asks, and answers with it.
   */
  totals(context: RequestContext, input: TotalsInput): Promise<Totals>;
  /**
   * F3: the portions that balance each person's day toward their targets. No HTTP route: the plan asks when it is
   * read. Not refused with `nutrition_off`, as the grams of an automatic portion are for everyone to see.
   */
  autoPortions(context: RequestContext, input: AutoPortionsInput): Promise<AutoPortions>;

  /**
   * E4: a batch's figures per 100 g of finished dish as they are now. Writes nothing. No HTTP route: the cook workflow
   * asks before stock changes. Like \`saveCook\` and \`removeCook\`, not refused with \`nutrition_off\`: a batch keeps its
   * figures for whoever has nutrition on later.
   */
  prepareCook(context: RequestContext, input: PrepareCookInput): Promise<CookNutrition>;
  /** D12: keeps them for the cook, which keeps the first ones it was given. No HTTP route. */
  saveCook(context: RequestContext, input: SaveCookInput): Promise<void>;
  /** F8a: deletes them; nothing to delete is fine. No HTTP route. */
  removeCook(context: RequestContext, input: RemoveCookInput): Promise<void>;

  /** D12: the cooks whose values are kept. No HTTP route. */
  listCooks(context: RequestContext): Promise<KeptCooks>;

  /**
   * F10: notes the day saving past days was first installed, once. No HTTP route, as for the three after it: the host
   * calls them. None is refused with `nutrition_off`.
   */
  startSaving(context: RequestContext, input: StartSavingInput): Promise<void>;
  /**
   * F10: the days up to `until` still to save: from the day after the last saved one, but none before someone's
   * nutrition was turned on or before saving was installed. None while nobody has nutrition on.
   */
  daysToSave(context: RequestContext, input: DaysToSaveInput): Promise<DaysToSave>;
  /** F10: saves a day as it is now, for those with nutrition on. A day already saved is left as it is. */
  snapshot(context: RequestContext, input: SnapshotInput): Promise<void>;
  /** F10: changes who ate the meals of a saved day, and how much; their values stay. Nothing happens to a day not saved. */
  correctSnapshot(context: RequestContext, input: CorrectSnapshotInput): Promise<void>;

  /** I3: whether a product or category counts in a food group, and who says so. */
  getFoodGroup(context: RequestContext, input: GetFoodGroupInput): Promise<FoodGroupView>;
  /** I3: the household's answer. Repeat-safe; refused with `changed_since_read` as `setFoodValues` is. */
  setFoodGroup(context: RequestContext, input: SetFoodGroupInput): Promise<FoodGroupView>;
  /** I3: takes the answer back, so the categories and rules speak again. */
  clearFoodGroup(context: RequestContext, input: ClearFoodGroupInput): Promise<FoodGroupView>;

  /** B3: a food's own values. */
  getFoodValues(context: RequestContext, input: GetFoodValuesInput): Promise<FoodValues>;
  /** B3: saves them as a whole. Repeat-safe; refused with `changed_since_read` if they changed after `expected_updated_at`. */
  setFoodValues(context: RequestContext, input: SetFoodValuesInput): Promise<FoodValues>;

  /** B5, B5a: the figures per 100 g or ml of any food; a category's are the range over the products inside it. */
  getFoodNutrition(context: RequestContext, input: GetFoodNutritionInput): Promise<FoodNutrition>;

  /** E4: a recipe's figures per 100 g of finished dish, through its sub-recipes. */
  getRecipeNutrition(context: RequestContext, input: GetRecipeNutritionInput): Promise<RecipeNutrition>;
  /** E12: one bowl of a template, as a range over what each part may take. */
  getTemplateNutrition(context: RequestContext, input: GetTemplateNutritionInput): Promise<TemplateNutrition>;

  /** B11: the products, not archived and not a recipe's dish, that lack a value, in the food list's order. */
  listGaps(context: RequestContext): Promise<Gaps>;

  /** ERD section 12: the events after `after`, oldest first. */
  listEvents(context: RequestContext, input: ListEventsInput): Promise<NutritionEvent[]>;
}
