// The recipes operations as other code sees them (ERD section 3). The module implements it (`createRecipes` in
// `src/`). Every operation takes the request context; reads need `recipes:read` and `catalog:read`, writes
// `recipes:write` and `catalog:write`.
import type { ListEventsInput } from "@gramstock/shared/events";
import type { RequestContext } from "@gramstock/shared/request-context";
import type { RecipesEvent } from "./events.ts";
import type {
  BowlRecipe,
  CheckMealsInput,
  CheckStockInput,
  CookIdInput,
  CookPlan,
  CookTakes,
  MealPlan,
  MealRecipeInput,
  PlanMealInput,
  MealCheck,
  CookRequest,
  CreateBowlInput,
  CreateRecipeInput,
  CreateTemplateInput,
  FilledTemplate,
  FillTemplateInput,
  ImportRecipeInput,
  PastedRead,
  ReadPastedInput,
  CheckTemplateStockInput,
  TemplateStock,
  OutputFoodInput,
  PlanCookInput,
  PrepareBowlInput,
  CookableNow,
  RecipeIdInput,
  RecordCookInput,
  RecipeSummary,
  RecipeView,
  ScaledRecipe,
  ScaleRecipeInput,
  StockCheck,
  TemplateIdInput,
  TemplateMeal,
  TemplateMealInput,
  TemplateView,
  UndoCheck,
  ConvertRecipeInput, UpdateRecipeInput,
  UpdateTemplateInput,
} from "./inputs.ts";
import type { CookRecord, RecipeRecord } from "./records.ts";

export interface Recipes {
  /** E1: makes a recipe and its dish in the food list. Sending it again changes nothing, and finishes one that failed halfway. */
  createRecipe(context: RequestContext, input: CreateRecipeInput): Promise<RecipeView>;
  /** E9a: what a paste would become: its lines, the foods and amounts found, and its steps. Writes nothing. */
  readPasted(context: RequestContext, input: ReadPastedInput): Promise<PastedRead>;
  /** E9a: makes a recipe and its dish from pasted text, which is kept. Sending the same name and texts again changes nothing. */
  importRecipe(context: RequestContext, input: ImportRecipeInput): Promise<RecipeView>;
  /** Saves a recipe whole. A new name renames the dish. Refused with `changed_since_read` if it changed after `expected_updated_at`. */
  updateRecipe(context: RequestContext, input: UpdateRecipeInput): Promise<RecipeView>;
  /**
   * E9c: saves the food and amount of every line of a recipe, which converts a pasted one and verifies an AI one.
   * Nothing else verifies one. Refused with `changed_since_read` if it changed after `expected_updated_at`.
   */
  convertRecipe(context: RequestContext, input: ConvertRecipeInput): Promise<RecipeView>;
  /** Deletes a recipe and its dish from the lists (ERD rule 6.3). Repeating it changes nothing. */
  archiveRecipe(context: RequestContext, input: RecipeIdInput): Promise<RecipeView>;

  /** One recipe, deleted ones too. */
  getRecipe(context: RequestContext, input: RecipeIdInput): Promise<RecipeView>;
  /** Every recipe that isn't deleted, by name. */
  listRecipes(context: RequestContext): Promise<RecipeSummary[]>;
  /** E7: the amounts for a batch of a target finished weight. */
  scaleRecipe(context: RequestContext, input: ScaleRecipeInput): Promise<ScaledRecipe>;
  /** E8, E12: which recipes and templates can be made from stock, every one that isn't deleted. Null without the stock module. Needs `stock:read` too. */
  cookableNow(context: RequestContext): Promise<CookableNow | null>;
  /** E8: what stock has for each ingredient of a batch. Null without the stock module, or when it can't be said (a loop, no ingredients). Needs `stock:read` too. */
  checkStock(context: RequestContext, input: CheckStockInput): Promise<StockCheck | null>;
  /**
   * F9: which of these meals stock covers, each taking its share before the next, sub-recipes included as for
   * "cookable now". Writes nothing. Null without the stock module. Needs `stock:read` too.
   */
  checkMeals(context: RequestContext, input: CheckMealsInput): Promise<MealCheck[] | null>;
  /** The recipe whose dish a food is, or null. */
  recipeOfFood(context: RequestContext, input: OutputFoodInput): Promise<RecipeRecord | null>;

  /** E12: makes a template. It has no dish, so it changes nothing in the food list. Sending it again changes nothing. */
  createTemplate(context: RequestContext, input: CreateTemplateInput): Promise<TemplateView>;
  /** Saves a template whole. Refused with `template_changed_since_read` if it changed after `expected_updated_at`. */
  updateTemplate(context: RequestContext, input: UpdateTemplateInput): Promise<TemplateView>;
  /** Deletes a template from the list (ERD rule 6.3). Repeating it changes nothing. */
  archiveTemplate(context: RequestContext, input: TemplateIdInput): Promise<TemplateView>;
  /** One template, deleted ones too. */
  getTemplate(context: RequestContext, input: TemplateIdInput): Promise<TemplateView>;
  /** Every template that isn't deleted, by name. */
  listTemplates(context: RequestContext): Promise<TemplateView[]>;

  /** E12: what stock has today of each food a template may use, for this many times one person's bowl. Null without the stock module. Needs `stock:read` too. */
  checkTemplateStock(context: RequestContext, input: CheckTemplateStockInput): Promise<TemplateStock | null>;

  /** F14: the foods that fill a template for a meal, from what stock has left on its day. Writes nothing. Without the stock module every food counts as there. Needs `stock:read` too. */
  fillTemplate(context: RequestContext, input: FillTemplateInput): Promise<FilledTemplate>;
  // A meal's own recipe is made and deleted with it, so only the host's workflows call these four (ERD section 12); they are not HTTP routes.
  /** F14: checks a bowl and works out its recipe. Writes nothing. */
  prepareBowl(context: RequestContext, input: PrepareBowlInput): Promise<BowlRecipe>;
  /** F14: makes the bowl's recipe, and its dish outside the food list. Repeating it changes nothing. */
  createBowl(context: RequestContext, input: CreateBowlInput): Promise<void>;
  /** F15: for each group of a template, what was in the house to make it of. Writes nothing. Needs `stock:read` too. */
  templateMeal(context: RequestContext, input: TemplateMealInput): Promise<TemplateMeal>;
  /** F15: makes the recipe of a meal logged by name or from a template, and its dish outside the food list. Repeating it changes nothing. */
  createMealRecipe(context: RequestContext, input: MealRecipeInput): Promise<void>;
  /** F14, F15: deletes a meal's own recipe and dish. Repeating it changes nothing. */
  archiveMealRecipe(context: RequestContext, input: RecipeIdInput): Promise<void>;

  /** F15: what taking the foods of a meal without a recipe would do. Changes nothing. Needs `stock:read` too. */
  planMeal(context: RequestContext, input: PlanMealInput): Promise<MealPlan>;

  /** F8: what cooking a batch would take from stock, for the person to confirm. Changes nothing. Needs `stock:read` too. */
  planCook(context: RequestContext, input: PlanCookInput): Promise<CookPlan>;
  /** F8: refuses a confirmed cook that couldn't be finished, before anything is written. */
  checkCook(context: RequestContext, input: CookRequest): Promise<CookTakes>;
  /** F8: records a batch made. Repeating it changes nothing. The host's cook workflow calls it. */
  recordCook(context: RequestContext, input: RecordCookInput): Promise<CookRecord>;
  getCook(context: RequestContext, input: CookIdInput): Promise<CookRecord>;
  /** F8a: marks a cook undone. Repeating it changes nothing. The host's undo workflow calls it. */
  markCookUndone(context: RequestContext, input: CookIdInput): Promise<CookRecord>;
  /** F8a: why a cook can't be undone, if it can't. Needs `stock:read` when there is stock. */
  checkUndo(context: RequestContext, input: CookIdInput): Promise<UndoCheck>;

  /** ERD section 12: the events after `after`, oldest first. */
  listEvents(context: RequestContext, input: ListEventsInput): Promise<RecipesEvent[]>;
}
