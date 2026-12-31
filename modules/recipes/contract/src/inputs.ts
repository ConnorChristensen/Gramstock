// What callers send the recipes module and what it returns, as Zod schemas. The module parses every input with
// these before using it. Amounts are plain numbers in g or ml with at most 3 decimals (ERD section 9); the
// module turns them into thousandths and refuses anything else.
import { z } from "zod";
import { Grams } from "@gramstock/shared/amounts/gram";
import { Millilitres } from "@gramstock/shared/amounts/millilitre";
import { LocalDate, Timestamp } from "@gramstock/shared/dates";
import { CookId, FoodId, MealSlotId, PackageId, PersonId, PlanEntryId, RecipeId, RecipeIngredientId, RecipeStepId, RecipeTemplateId, RecipeTemplatePartId } from "@gramstock/shared/ids";
import { DateOrder } from "@gramstock/shared/printed-date";
import { StockError } from "@gramstock/stock-contract/errors";
import { PastDate } from "@gramstock/stock-contract/inputs";
import { DateOrigin, DateType, PackageRecord, ShelfLifeDays } from "@gramstock/stock-contract/records";
import { FoodName } from "@gramstock/catalog-contract/records";
import { AmountEach, CookRecord, IngredientNote, IngredientRecord, MAX_TIMERS_PER_STEP, OriginalUnit, RecipeName, RecipeRecord, RecipeType, StepRecord, StepText, StepTimer, TemplateName, TemplatePartName, TemplatePartRecord, TemplateRecord, TemplateRowRecord } from "./records.ts";

/** One step as sent. Its position is its place in the list. */
export const StepInput = z.object({ id: RecipeStepId, text: StepText, timers: z.array(StepTimer).max(MAX_TIMERS_PER_STEP).default([]) });
export type StepInput = z.input<typeof StepInput>;

/** One ingredient as sent. It names its step, and its position in the step follows the order sent. */
export const IngredientInput = z.object({
  id: RecipeIngredientId,
  step_id: RecipeStepId,
  food_id: FoodId,
  /** Above 0, in the food's measure. */
  amount: z.number(),
  optional: z.boolean().default(false),
  note: IngredientNote.nullable().default(null),
});
export type IngredientInput = z.input<typeof IngredientInput>;

/**
 * E9a: in a save of an unconverted recipe, a line that was pasted may still lack its amount, or its food and amount.
 * A line added by hand may not.
 */
export const UpdateIngredientInput = IngredientInput.extend({ food_id: FoodId.nullable(), amount: z.number().nullable() });
export type UpdateIngredientInput = z.input<typeof UpdateIngredientInput>;

/** A recipe is saved whole, steps and ingredients included. */
const contents = {
  name: RecipeName,
  type: RecipeType,
  no_cooking: z.boolean().default(false),
  /** In grams, above 0; null to estimate it from the ingredients (E3). */
  finished_weight_g: z.number().nullable().default(null),
  steps: z.array(StepInput).max(200),
  ingredients: z.array(IngredientInput).max(500),
};

/** E9a, K7: the longest a pasted or imported text may be, in characters. */
export const MAX_PASTE = 100_000;

const original = z.string().max(MAX_PASTE).nullable().default(null);

/** K7: in a recipe AI converted, a step or line carries what it came from. */
export const CreateStepInput = StepInput.extend({ original_text: original });
export type CreateStepInput = z.input<typeof CreateStepInput>;
export const CreateIngredientInput = IngredientInput.extend({ original_text: original, original_amount: z.number().positive().nullable().default(null), original_unit: OriginalUnit.nullable().default(null) });
export type CreateIngredientInput = z.input<typeof CreateIngredientInput>;

/** K7: the longest a link to a recipe may be. The provider opens none over 250, and says so itself. */
export const MAX_LINK = 2000;

/** K7: a link to a web page, as typed, without the space around it. */
export const RecipeLink = z
  .string()
  .trim()
  .max(MAX_LINK)
  .pipe(z.url({ protocol: /^https?$/u, hostname: z.regexes.domain }));

/** K7: what AI was given to read a recipe from. */
export const AiSource = z.union([z.strictObject({ text: z.string().min(1).max(MAX_PASTE) }), z.strictObject({ url: RecipeLink })]);
export type AiSource = z.input<typeof AiSource>;

/** E1. The caller chooses every ID, so sending the same request twice changes nothing (ERD rule 6.8). */
export const CreateRecipeInput = z.object({
  id: RecipeId,
  /** The ID the dish gets in the food list. */
  output_food_id: FoodId,
  ...contents,
  steps: z.array(CreateStepInput).max(200),
  ingredients: z.array(CreateIngredientInput).max(500),
  /** K7: set when AI filled the form in, with the text or link it was given. The recipe is then saved as not verified. Without it, no step or line has an original. */
  ai_import: AiSource.nullable().default(null),
});
export type CreateRecipeInput = z.input<typeof CreateRecipeInput>;
export type CreateRecipeCommand = z.output<typeof CreateRecipeInput>;

export const UpdateRecipeInput = z.object({
  id: RecipeId,
  /** The `updated_at` the caller read; refused with `changed_since_read` if the recipe has changed since. */
  expected_updated_at: Timestamp,
  ...contents,
  ingredients: z.array(UpdateIngredientInput).max(500),
});
export type UpdateRecipeInput = z.input<typeof UpdateRecipeInput>;
export type UpdateRecipeCommand = z.output<typeof UpdateRecipeInput>;

/** E9c: the food and amount of every line, as measured out. Finishing converts a pasted recipe and verifies an AI one. */
export const ConvertRecipeInput = z.object({
  id: RecipeId,
  /** The `updated_at` the caller read; refused with `changed_since_read` if the recipe has changed since. */
  expected_updated_at: Timestamp,
  lines: z.array(z.object({ id: RecipeIngredientId, food_id: FoodId, amount: z.number() })).max(500),
});
export type ConvertRecipeInput = z.input<typeof ConvertRecipeInput>;

export const RecipeIdInput = z.object({ id: RecipeId });
export type RecipeIdInput = z.input<typeof RecipeIdInput>;

export const OutputFoodInput = z.object({ food_id: FoodId });
export type OutputFoodInput = z.input<typeof OutputFoodInput>;

/** E9a: the two boxes as pasted. They are read in one place, the module, and kept byte for byte. */
const boxes = { ingredients: z.string().max(MAX_PASTE), steps: z.string().max(MAX_PASTE) };

export const ReadPastedInput = z.object(boxes);
export type ReadPastedInput = z.input<typeof ReadPastedInput>;

/** E9a. The caller chooses the recipe's and dish's IDs; sending the same name and texts again changes nothing (ERD rule 6.8). */
export const ImportRecipeInput = z.object({
  id: RecipeId,
  /** The ID the dish gets in the food list. */
  output_food_id: FoodId,
  name: RecipeName,
  ...boxes,
});
export type ImportRecipeInput = z.input<typeof ImportRecipeInput>;

/** E9a: why a paste can't be saved. */
export const PasteProblem = z.discriminatedUnion("code", [
  z.object({ code: z.literal("too_many_lines"), count: z.int() }),
  z.object({ code: z.literal("too_many_steps"), count: z.int() }),
  /** `step` counts from 1. */
  z.object({ code: z.literal("step_too_long"), step: z.int() }),
  /** A line with more beside its food than a note holds. */
  z.object({ code: z.literal("line_too_long"), text: z.string() }),
]);
export type PasteProblem = z.infer<typeof PasteProblem>;

/** E9a: one pasted ingredient line, as it would be saved. */
export const PastedIngredient = z.object({
  text: z.string(),
  /** Null when no food is found by the line's name. */
  food_id: FoodId.nullable(),
  /** In the food's measure; null when the line states none that can be filled in. */
  amount: z.number().nullable(),
  optional: z.boolean(),
  note: z.string().nullable(),
  /** The step it goes in, counting from 0. */
  step: z.int(),
});
export type PastedIngredient = z.infer<typeof PastedIngredient>;

/** E9a: what a paste would become. */
export const PastedRead = z.object({
  lines: z.array(PastedIngredient),
  /** The lines left out as headings. */
  headings: z.array(z.string()),
  steps: z.object({ texts: z.array(z.string()), by: z.enum(["paragraphs", "lines"]) }),
  problems: z.array(PasteProblem),
});
export type PastedRead = z.infer<typeof PastedRead>;

/** E7: "make about 1.5 kg". */
export const ScaleRecipeInput = z.object({
  id: RecipeId,
  /** The finished weight to make, in grams, above 0. */
  target_g: z.number(),
});
export type ScaleRecipeInput = z.input<typeof ScaleRecipeInput>;

/** E5: one link of a loop: this recipe uses `food_id` (a dish, or a category holding one), which leads to the next link's recipe. */
export const LoopLink = z.object({ recipe_id: RecipeId, food_id: FoodId });
export type LoopLink = z.infer<typeof LoopLink>;

/** A loop: the last link leads back to the first. */
export const LoopPath = z.array(LoopLink).min(1);
export type LoopPath = z.infer<typeof LoopPath>;

/** E2, E3: what a batch weighs when made as written. */
export const FinishedWeight = z.object({
  /** Null when there is nothing to tell it from: no weighed weight and no ingredients. */
  weight_g: Grams.nullable(),
  /** True while it is the ingredient sum standing in for a weighing. A "no cooking" recipe's sum is its weight. */
  estimated: z.boolean(),
});
export type FinishedWeight = z.infer<typeof FinishedWeight>;

/** One recipe in full. */
export const RecipeView = z.object({
  recipe: RecipeRecord,
  steps: z.array(StepRecord),
  /** In step order, then in order within the step (E1). */
  ingredients: z.array(IngredientRecord),
  finished: FinishedWeight,
  /** E5: the loop this recipe is in or leads into; while there is one it can't be calculated, planned or cooked. */
  loop: LoopPath.nullable(),
  /** The newest cook that hasn't been undone, or null if it was never cooked. */
  last_cook: CookRecord.nullable(),
  /** E9a: for each unfinished line whose pasted text states a metric amount, that amount: it fills the box once the food is chosen. */
  stated: z.array(z.object({ ingredient_id: RecipeIngredientId, amount: z.number(), measure: z.enum(["g", "ml"]) })),
});
export type RecipeView = z.infer<typeof RecipeView>;

/** A recipe in the list. */
export const RecipeSummary = z.object({
  recipe: RecipeRecord,
  finished: FinishedWeight,
  loop: LoopPath.nullable(),
  /** The foods of its ingredients, each once, so a screen can search by ingredient. */
  food_ids: z.array(FoodId),
  /** As in `RecipeView`. */
  last_cook: CookRecord.nullable(),
});
export type RecipeSummary = z.infer<typeof RecipeSummary>;

/** E7: the ingredients' amounts for a batch of `target_g`. */
export const ScaledRecipe = z.object({
  recipe_id: RecipeId,
  target_g: Grams,
  /** The ingredients of the recipe with each amount scaled, rounded to the nearest thousandth. */
  ingredients: z.array(IngredientRecord),
});
export type ScaledRecipe = z.infer<typeof ScaledRecipe>;

/** E8: whether one recipe can be cooked from what is in stock, for a batch of its finished weight. */
export const RecipeCookability = z.object({
  recipe_id: RecipeId,
  /**
   * The foods there isn't enough of, in the order the recipe uses them; none means cookable now. Null when
   * that can't be said: the recipe is in a loop, or has no ingredients.
   */
  missing: z.array(FoodId).nullable(),
});
export type RecipeCookability = z.infer<typeof RecipeCookability>;

/** E8, E12: whether one person's bowl of a template can be filled from what is in stock. */
export const TemplateCookability = z.object({
  template_id: RecipeTemplateId,
  /**
   * The parts that can't be filled, in the template's order, those with a minimum of 0 left out; none means cookable now.
   * Null when there are too many combinations of foods to work out.
   */
  missing: z.array(RecipeTemplatePartId).nullable(),
});
export type TemplateCookability = z.infer<typeof TemplateCookability>;

/** E8: every recipe and template of the household, from one read of stock. */
export const CookableNow = z.object({ recipes: z.array(RecipeCookability), templates: z.array(TemplateCookability) });
export type CookableNow = z.infer<typeof CookableNow>;

/** F9: one meal that still has to take from stock: a batch of a recipe to cook, or an amount of a food to eat. */
export const MealToCheck = z.object({
  /** The caller's own ID for it, given back with the answer. */
  id: z.uuidv7(),
  what: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("recipe"), recipe_id: RecipeId, target_g: z.number() }),
    /** In the food's measure. */
    z.object({ kind: z.literal("food"), food_id: FoodId, amount: z.number() }),
  ]),
});
export type MealToCheck = z.input<typeof MealToCheck>;

/** F9: the meals in the order they will be eaten. */
export const CheckMealsInput = z.object({ meals: z.array(MealToCheck).max(500) });
export type CheckMealsInput = z.input<typeof CheckMealsInput>;

export const MealCheck = z.object({
  id: z.uuidv7(),
  /**
   * The foods there isn't enough of once the meals before it have had theirs; none means stock covers it. Null
   * when that can't be said: the recipe is deleted, in a loop, or has no ingredients.
   */
  missing: z.array(FoodId).nullable(),
});
export type MealCheck = z.infer<typeof MealCheck>;

export const CheckStockInput = z.object({
  id: RecipeId,
  /** The finished weight to make, in grams, above 0; null for the recipe's own. */
  target_g: z.number().nullable().default(null),
});
export type CheckStockInput = z.input<typeof CheckStockInput>;

const amount = z.union([Grams, Millilitres]);

/** E8: what stock has for one ingredient line. Amounts are in the food's measure. */
export const LineStock = z.discriminatedUnion("status", [
  /** B9a: never kept in stock, so always there. */
  z.object({ status: z.literal("not_stocked"), ingredient_id: RecipeIngredientId }),
  z.object({
    status: z.literal("stocked"),
    ingredient_id: RecipeIngredientId,
    /** Everything in stock of the food. */
    in_stock: amount,
    /** The part of it in frozen packages. */
    frozen: amount,
    /** What the batch needs of the food, over every line and level; for an optional line, the line's own amount. */
    need: amount,
    /** How much of `need` stock covers, once a product has had its share before a category holding it. */
    have: amount,
    /** E5: set when the food is a dish there isn't enough of, and the rest is counted through its ingredients: those of them that are missing. */
    made_from: z.object({ missing: z.array(FoodId) }).nullable(),
  }),
]);
export type LineStock = z.infer<typeof LineStock>;

/** E8: a batch of one recipe against stock. */
export const StockCheck = z.object({
  recipe_id: RecipeId,
  /** One per ingredient, in the recipe's order. */
  lines: z.array(LineStock),
  /** As in `RecipeCookability`: none means cookable now. */
  missing: z.array(FoodId),
});
export type StockCheck = z.infer<typeof StockCheck>;

/** F8: one thing that went into a cook, a product or category, or a recipe's dish. */
export const UsedLine = z.object({
  /** The recipe's food this stands in place of; null for one the recipe doesn't have. */
  for_food: FoodId.nullable(),
  food_id: FoodId,
  /** Above 0, in the food's own measure. */
  amount: z.number(),
});
export type UsedLine = z.infer<typeof UsedLine>;

/** F15: what taking these foods would do, for a meal that has no recipe yet. */
export const PlanMealInput = z.object({
  used: z.array(UsedLine.pick({ food_id: true, amount: true })).max(500),
  without: z.array(PackageId).max(2_000).default([]),
});
export type PlanMealInput = z.input<typeof PlanMealInput>;

/** F8: what cooking a batch would do, for the person to confirm. */
export const PlanCookInput = z.object({
  id: RecipeId,
  /** The finished weight to make, in grams, above 0; null for the recipe's own. */
  target_g: z.number().nullable().default(null),
  /** D7a: packages the person won't use, as they are past their date. */
  without: z.array(PackageId).max(2_000).default([]),
  /** What was used, as the person has it; null for the recipe's own amounts. */
  used: z.array(UsedLine).max(500).nullable().default(null),
});
export type PlanCookInput = z.input<typeof PlanCookInput>;

/** What would be taken from one package (D7). */
export const PlannedPackage = z.object({
  package: PackageRecord,
  /** What its date means, read from the product now; null if unknown. */
  date_type: DateType.nullable(),
  /** D7a: set when it is past its date, and needed because the other packages don't cover the batch: the person is asked whether to use it. */
  past: PastDate.nullable(),
  /** Only an optional ingredient needs it, so the recipe doesn't rely on it (E8a). */
  optional: z.boolean(),
  amount,
  /** Set when the package is taken for a food that isn't its own product: a category holding it. */
  for_food: FoodId.nullable(),
  /** E5: set when it is taken only to make this sub-recipe's dish. */
  for_dish: FoodId.nullable(),
});
export type PlannedPackage = z.infer<typeof PlannedPackage>;

/** A food the batch needs of which nothing is in stock. */
export const PlannedNothing = z.object({ food_id: FoodId, for_dish: FoodId.nullable() });
export type PlannedNothing = z.infer<typeof PlannedNothing>;

/** What a confirmation needs to know about the leftovers of a recipe's dish (D12, C1, C2). */
export const LeftoverPlan = z.object({
  /** B9a: the dish is never kept in stock, so there are no leftovers. */
  not_stocked: z.boolean(),
  date_type: DateType,
  /** The dish's shelf lives, for the default date; null when not set. */
  sealed_days: ShelfLifeDays.nullable(),
  frozen_days: ShelfLifeDays.nullable(),
  usually_frozen: z.boolean(),
  /** The household's day, which a default date counts from. */
  today: LocalDate,
  /** C6: the order a date is typed in. */
  date_order: DateOrder,
});
export type LeftoverPlan = z.infer<typeof LeftoverPlan>;

export const CookStockPlan = z.object({
  /** In the order the recipe uses their foods, each package once. */
  packages: z.array(PlannedPackage),
  nothing: z.array(PlannedNothing),
  /** D11: what stock can't cover of the required amounts. */
  shortfalls: z.array(z.object({ food_id: FoodId, amount })),
  leftovers: LeftoverPlan,
});
export type CookStockPlan = z.infer<typeof CookStockPlan>;

export const MealPlan = z.object({
  /** The batch the amounts are for: the asked target, else the finished weight; null when the recipe has none. */
  target_g: Grams.nullable(),
  finished: FinishedWeight,
  /** The recipe's amounts for the batch, one row per food, in the order first used. */
  rows: z.array(
    z.object({
      food_id: FoodId,
      amount,
      /** The part of `amount` from optional lines. */
      optional_amount: amount,
      /** The line to start with; null when more than one product of a category is in stock, and the person says which. */
      fill: z.object({ food_id: FoodId, amount }).nullable(),
      /** The products to choose from then, with the row's amount in each one's measure; empty otherwise. */
      choices: z.array(z.object({ food_id: FoodId, amount })),
    }),
  ),
  /** What is in stock of each food a row or a used line may name, in its own measure. */
  held: z.array(z.object({ food_id: FoodId, amount, packages: z.number().int() })),
  /** What taking `used`, or else the recipe's amounts, would do. Null without the stock module: a cook is then only recorded. */
  stock: CookStockPlan.nullable(),
});
export type MealPlan = z.infer<typeof MealPlan>;

export const CookPlan = MealPlan.extend({ recipe_id: RecipeId });
export type CookPlan = z.infer<typeof CookPlan>;

/** F8: a confirmed cook. The caller chooses the IDs, so sending it twice cooks once. */
export const CookRequest = z.object({
  id: CookId,
  recipe_id: RecipeId,
  /** How much was made, in grams, above 0. */
  made_g: z.number(),
  /** How much of it was eaten at once, in grams: the rest is leftovers (D12). */
  eaten_g: z.number().default(0),
  /** E2: save `made_g` as the recipe's finished weight; only while that weight is estimated. */
  save_finished_weight: z.boolean().default(false),
  /** What was used (F8), from which stock picks the packages. */
  used: z.array(UsedLine).max(500),
  /** The batch the recipe's amounts were shown for, in grams, which `used` stands against; null for the recipe's own. */
  target_g: z.number().nullable().default(null),
  /** D7a: packages the person won't use. */
  without: z.array(PackageId).max(2_000).default([]),
  /** D7a: the packages past their date that the person said to use. */
  past_date_ok: z.array(PackageId).max(2_000).default([]),
  /**
   * The meal this cooks, with who ate and how much; `eaten_g` is their sum. A planned one is marked cooked; with `add`
   * it isn't on the plan yet and is put there, under `entry_id`, by someone eating it. Null for a cook off the plan.
   */
  meal: z
    .object({
      entry_id: PlanEntryId,
      eaten: z.array(z.object({ person_id: PersonId, grams: z.number() })).max(100),
      /** F11: the plates were weighed, so `eaten` is measured. */
      plates_weighed: z.boolean().default(false),
      /** F15: where to put it on the plan. */
      add: z.object({ date: LocalDate, slot_id: MealSlotId }).nullable().default(null),
    })
    .nullable()
    .default(null),
  /** The package the leftovers become; null when there are none to keep. */
  leftovers: z
    .object({
      package_id: PackageId,
      frozen: z.boolean(),
      /** Null for a dish that doesn't expire. */
      date: LocalDate.nullable(),
      /** True when `date` is the default the screen worked out, not one typed. */
      date_is_default: z.boolean(),
    })
    .nullable()
    .default(null),
});
export type CookRequest = z.input<typeof CookRequest>;
export type CookCommand = z.output<typeof CookRequest>;

/** F15: what a logged template asks. `without` are packages the person won't use (D7a). */
export const TemplateMealInput = z.object({ id: RecipeTemplateId, without: z.array(PackageId).max(2_000).default([]) });
export type TemplateMealInput = z.input<typeof TemplateMealInput>;

export const TemplateMeal = z.object({
  /** One for each group of the template, in its order. */
  groups: z.array(
    z.object({
      part_id: RecipeTemplatePartId,
      /** The only food the group can be, to fill in; null when the person says which. */
      fill: FoodId.nullable(),
      /** The products in the house among the group's foods; when there are none, the foods themselves. */
      choices: z.array(
        z.object({
          food_id: FoodId,
          amount_each: AmountEach,
          /** In the food's own measure; null when it is never kept, or without the stock module. */
          in_stock: z.number().nullable(),
        }),
      ),
    }),
  ),
});
export type TemplateMeal = z.infer<typeof TemplateMeal>;

/**
 * F15: a meal logged by name or from a template, which is a cook of a recipe made for it from what was used. The
 * caller chooses the recipe's and its dish's IDs too.
 */
export const LogMealRequest = CookRequest.pick({ id: true, recipe_id: true, made_g: true, eaten_g: true, without: true, past_date_ok: true, leftovers: true })
  .extend({
    output_food_id: FoodId,
    name: RecipeName,
    /** The template it was made from; null for a meal that only has a name. */
    template_id: RecipeTemplateId.nullable().default(null),
    used: z.array(UsedLine.pick({ food_id: true, amount: true })).min(1).max(500),
    /** The meal to put on the plan; null when nobody ate, or without a planner. */
    meal: z
      .object({
        entry_id: PlanEntryId,
        eaten: z.array(z.object({ person_id: PersonId, grams: z.number() })).min(1).max(100),
        plates_weighed: z.boolean().default(false),
        add: z.object({ date: LocalDate, slot_id: MealSlotId }),
      })
      .nullable(),
  })
  // Without a meal on the plan there would be nothing to show for a meal that only has a name.
  .refine((request) => request.template_id !== null || request.meal !== null, { error: "nobody_ate", path: ["meal"] });
export type LogMealRequest = z.input<typeof LogMealRequest>;
export type LogMealCommand = z.output<typeof LogMealRequest>;

/** What stock is asked to take for a cook, and what it can't cover. */
export const CookTakes = z.object({
  /** One per package. */
  deductions: z.array(z.object({ package_id: PackageId, amount: z.number(), expected_updated_at: Timestamp })),
  shortfalls: z.array(z.object({ food_id: FoodId, amount: z.number() })),
});
export type CookTakes = z.output<typeof CookTakes>;

export const CookIdInput = z.object({ cook_id: CookId });
export type CookIdInput = z.input<typeof CookIdInput>;

/** What the cook workflow tells the module once stock has been taken from. */
export const RecordCookInput = z.object({
  id: CookId,
  recipe_id: RecipeId,
  made_g: z.number(),
  save_finished_weight: z.boolean().default(false),
  cooked_at: Timestamp,
});
export type RecordCookInput = z.input<typeof RecordCookInput>;

/** F8a: whether a cook can be undone, and if not, why. */
export const UndoCheck = z.object({ blocked: StockError.nullable() });
export type UndoCheck = z.infer<typeof UndoCheck>;

/** What every kind of part has. */
const partFields = {
  id: RecipeTemplatePartId,
  /** What to do with it ("Fry it and lay it on top"). */
  instructions: StepText.nullable().default(null),
};
/** A category, product or recipe in a part, with the amount of each food it allows. */
export const TemplateRowInput = z.strictObject({
  food_id: FoodId,
  /** A whole number in the unit of whichever food is picked. */
  amount_each: AmountEach,
  /** The foods ticked inside a category; none for a food that is allowed itself. */
  ticked: z.array(FoodId).max(200).default([]),
});
export type TemplateRowInput = z.input<typeof TemplateRowInput>;

/** E12: one part as sent. Its position is its place in the list, and each row's likewise. */
export const TemplatePartInput = z.strictObject({
  ...partFields,
  name: TemplatePartName,
  /** The fewest foods a bowl must have, and the most it takes, which is no less. */
  min_count: z.int().min(0).max(200).default(0),
  /** Null: no maximum. */
  max_count: z.int().min(1).max(200).nullable().default(null),
  rows: z.array(TemplateRowInput).max(200),
});
export type TemplatePartInput = z.input<typeof TemplatePartInput>;
export type TemplatePartCommand = z.output<typeof TemplatePartInput>;

/** A template is saved whole, parts and choices included. */
const templateContents = { name: TemplateName, type: RecipeType, parts: z.array(TemplatePartInput).max(50) };

/** E12. The caller chooses every ID, so sending the same request twice changes nothing (ERD rule 6.8). */
export const CreateTemplateInput = z.object({ id: RecipeTemplateId, ...templateContents });
export type CreateTemplateInput = z.input<typeof CreateTemplateInput>;

export const UpdateTemplateInput = z.object({
  id: RecipeTemplateId,
  /** The `updated_at` the caller read; refused with `template_changed_since_read` if the template has changed since. */
  expected_updated_at: Timestamp,
  ...templateContents,
});
export type UpdateTemplateInput = z.input<typeof UpdateTemplateInput>;

export const TemplateIdInput = z.object({ id: RecipeTemplateId });
export type TemplateIdInput = z.input<typeof TemplateIdInput>;

/** One template in full. */
export const TemplateView = z.object({
  template: TemplateRecord,
  /** By position, each with its rows by position, and each row with its ticks in no particular order. */
  parts: z.array(TemplatePartRecord.extend({ rows: z.array(TemplateRowRecord.extend({ ticked: z.array(FoodId) })) })),
  /** Its foods and categories deleted from the food list since it was saved: it can't be saved again with them. */
  deleted_food_ids: z.array(FoodId),
  /** Ticks whose food is no longer inside its row's category: still allowed, but the template can't be saved again with them. */
  moved_foods: z.array(z.object({ part_id: RecipeTemplatePartId, food_id: FoodId })),
  /** The newest cook of a meal made from it that hasn't been undone, or null if there is none (F14). */
  last_cooked_at: Timestamp.nullable(),
});
export type TemplateView = z.infer<typeof TemplateView>;

/** E12: what stock has for a template, for this many times one person's bowl. */
export const CheckTemplateStockInput = z.object({
  id: RecipeTemplateId,
  /** Above 0, with at most 3 decimals. */
  times: z.number().default(1),
});
export type CheckTemplateStockInput = z.input<typeof CheckTemplateStockInput>;

/** What covering an amount takes: packages in date, frozen ones, or ones past their date (D7a). */
const Reliance = z.enum(["fresh", "frozen", "past_date"]);

/** One food a part may use, judged by itself. Amounts are in the food's measure, and expired packages count only in `expired`. */
export const TemplateFoodStock = z.object({
  food_id: FoodId,
  need: amount,
  /** Null for a food never kept in stock (B9a). */
  in_stock: amount.nullable(),
  /** The part of `in_stock` in frozen packages. */
  frozen: amount,
  /** What covering `need` takes, or null when there isn't enough. With less than `need` in stock, the rest is made from the dish's recipe (E5). */
  relies_on: Reliance.nullable(),
  /** The first date among the packages it would take. */
  date: LocalDate.nullable(),
  /** C11: whether that date was worked out; null without a date. */
  date_origin: DateOrigin.nullable(),
  /** Set when one of those is past its date: overdue, or not known which kind of date it is. */
  past: PastDate.nullable(),
  /** What there isn't enough of: the food itself, or what its recipe lacks. */
  missing: z.array(FoodId),
  /** What is in expired packages, and the first of their dates; null when there are none. */
  expired: z.object({ amount, date: LocalDate.nullable(), date_origin: DateOrigin.nullable() }).nullable(),
});
export type TemplateFoodStock = z.infer<typeof TemplateFoodStock>;

export const TemplateStock = z.object({
  template_id: RecipeTemplateId,
  /** The household's day the dates were judged on. */
  today: LocalDate,
  /** As in `TemplateCookability`, for the amounts asked about. */
  missing: z.array(RecipeTemplatePartId).nullable(),
  /** In the template's order, each with every food it may use that isn't deleted, best first. */
  parts: z.array(z.object({ id: RecipeTemplatePartId, foods: z.array(TemplateFoodStock) })),
});
export type TemplateStock = z.infer<typeof TemplateStock>;

/** F14: the meal a template is filled for. */
export const FillTemplateInput = z.object({
  template_id: RecipeTemplateId,
  /** The day it is eaten. */
  on: LocalDate,
  /** How many people eat it. */
  people: z.int().min(1).max(100),
  /** The meals that take their share first, in order (F9). */
  before: z.array(MealToCheck).max(500),
});
export type FillTemplateInput = z.input<typeof FillTemplateInput>;

/** One food a part may use. Amounts are in the food's measure. */
export const BowlChoice = z.object({
  food_id: FoodId,
  /** One person's amount. */
  each: AmountEach,
  /** Everyone's. */
  need: amount,
  /** What there is now; null for a food never kept in stock (B9a). */
  in_stock: amount.nullable(),
  /** What the meals before this one leave of it. */
  left: amount.nullable(),
  /** What covering everyone takes: packages in date, frozen ones, or ones past their date by then (D7a). Null when there isn't enough. */
  relies_on: Reliance.nullable(),
  /** The first date among the packages it would take. */
  date: LocalDate.nullable(),
  /** C11: whether that date was worked out; null without a date. */
  date_origin: DateOrigin.nullable(),
  /** What there isn't enough of: the food itself, or what its recipe lacks. */
  missing: z.array(FoodId),
});
export type BowlChoice = z.infer<typeof BowlChoice>;

export const BowlPartView = TemplatePartRecord.pick({ id: true, name: true, min_count: true, max_count: true }).extend({
  /** The first row's food, which names a part that has no name. */
  first_food_id: FoodId,
  /** The foods it was filled with, best first: at least `min_count` and at most `max_count`, and fewer only when too few of its foods are left in the food list. */
  picks: z.array(FoodId),
  /** Everything it may use, best first. */
  choices: z.array(BowlChoice),
});
export type BowlPartView = z.infer<typeof BowlPartView>;

/** F14: a template filled for one meal. */
export const FilledTemplate = z.object({ template: TemplateRecord, parts: z.array(BowlPartView) });
export type FilledTemplate = z.infer<typeof FilledTemplate>;

/** F14: the bowl a person settled on. */
export const PrepareBowlInput = z.object({
  recipe_id: RecipeId,
  /** The ID the bowl's dish gets in the catalog. */
  output_food_id: FoodId,
  template_id: RecipeTemplateId,
  /** The template's `updated_at` as read: a bowl of parts that changed since is refused with `template_changed_since_read`. */
  template_updated_at: Timestamp,
  date: LocalDate,
  people: z.int().min(1).max(100),
  /** The foods of each part; one left out has none. */
  parts: z.array(z.object({ part_id: RecipeTemplatePartId, food_ids: z.array(FoodId).max(200) })).max(50),
});
export type PrepareBowlInput = z.input<typeof PrepareBowlInput>;

/** F14: everything a bowl's recipe is made from, so that making it depends on nothing that may change meanwhile. */
export const BowlRecipe = z.object({
  recipe_id: RecipeId,
  output_food_id: FoodId,
  template_id: RecipeTemplateId,
  /** The template's name, which the plan shows. */
  name: RecipeName,
  /** The same with the date, so that leftovers can be told apart. */
  dish_name: FoodName,
  steps: z.array(StepInput),
  /** For everyone together. */
  ingredients: z.array(IngredientInput),
  /** What one person gets, in grams, a millilitre counting as a gram. */
  portion_g: z.number(),
});
export type BowlRecipe = z.infer<typeof BowlRecipe>;
export type CreateBowlInput = z.input<typeof BowlRecipe>;

/** F15: the recipe of a meal logged by name. */
export const MealRecipe = z.object({
  recipe_id: RecipeId,
  output_food_id: FoodId,
  /** As typed, which the plan shows. */
  name: RecipeName,
  /** The day of the meal, which the dish's name carries. */
  date: LocalDate,
  /** The template it was made from, which makes it a bowl like any other (F14). */
  template_id: RecipeTemplateId.nullable().default(null),
  ingredients: z.array(UsedLine.pick({ food_id: true, amount: true })).min(1).max(500),
});
export type MealRecipeInput = z.input<typeof MealRecipe>;
