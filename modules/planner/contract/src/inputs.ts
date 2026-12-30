// The inputs of the planner operations and what they answer with. IDs are the caller's, so that sending a request
// again is the same request. Amounts in an input are plain numbers in g or ml; the module checks them.
import { z } from "zod";
import { DayTotals, Served, Totals, WeekTotals } from "@gramstock/nutrition-contract/inputs";
import { TargetNutrient } from "@gramstock/nutrition-contract/nutrients";
import { Measure } from "@gramstock/shared/amounts/shared";
import { Grams } from "@gramstock/shared/amounts/gram";
import { Millilitres } from "@gramstock/shared/amounts/millilitre";
import { LocalDate, Timestamp } from "@gramstock/shared/dates";
import { CookId, FoodId, MealSlotId, PersonId, PlanDishId, PlanEntryId, RecipeId, RecipeTemplateId } from "@gramstock/shared/ids";
import { Locale } from "@gramstock/shared/request-context";
import { PrepareBowlInput } from "@gramstock/recipes-contract/inputs";
import { PortionOrigin, PortionRecord, SkipRecord, SlotName, SlotRecord, WeekDay } from "./records.ts";

/** The most slots a household can have at once. */
export const MAX_SLOTS = 12;

/** A5-style whole save: the slots there should be, in order. One left out is removed. */
export const UpdateSlotsInput = z.object({
  slots: z
    .array(z.object({ id: MealSlotId, name: SlotName }))
    .min(1)
    .max(MAX_SLOTS)
    .refine((slots) => new Set(slots.map((slot) => slot.id)).size === slots.length, "duplicate_ids"),
  /** The `updated_at` of the slots as read. */
  expected_updated_at: Timestamp,
});
export type UpdateSlotsInput = z.input<typeof UpdateSlotsInput>;

export const UpdateSettingsInput = z.object({ week_start: WeekDay, expected_updated_at: Timestamp });
export type UpdateSettingsInput = z.input<typeof UpdateSettingsInput>;

export const SetUsualPortionInput = z.object({
  person_id: PersonId,
  /** Grams above 0, or null for none. */
  grams: z.number().nullable(),
  /** The `updated_at` of the portion as read; null if it was never set. */
  expected_updated_at: Timestamp.nullable(),
});
export type SetUsualPortionInput = z.input<typeof SetUsualPortionInput>;

export const GetWeekInput = z.object({
  /** A day of the week wanted; null for the household's today. */
  date: LocalDate.nullable().default(null),
});
export type GetWeekInput = z.input<typeof GetWeekInput>;

export const PortionInput = z.object({
  person_id: PersonId,
  /** Above 0, in grams, or in ml for a liquid food. */
  grams: z.number(),
  origin: PortionOrigin,
});
export type PortionInput = z.input<typeof PortionInput>;

/** F2: at least one person, each once. */
const portions = z
  .array(PortionInput)
  .min(1)
  .max(100)
  .refine((rows) => new Set(rows.map((row) => row.person_id)).size === rows.length, "duplicate_ids");

export const AddEntryInput = z.object({
  id: PlanEntryId,
  date: LocalDate,
  slot_id: MealSlotId,
  what: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("cook"), recipe_id: RecipeId, extra_g: z.number().default(0) }),
    z.object({ kind: z.literal("from_batch"), batch_dish_id: PlanDishId }),
    z.object({ kind: z.literal("food"), food_id: FoodId }),
  ]),
  portions,
});
export type AddEntryInput = z.input<typeof AddEntryInput>;

const eaters = z
  .array(PersonId)
  .min(1)
  .max(100)
  .refine((ids) => new Set(ids).size === ids.length, "duplicate_ids");

/**
 * F3a: the asking person's shares, saved whole: whole percentages adding up to 100, or none to have no shares.
 */
export const SetSlotSharesInput = z.object({
  shares: z
    .array(z.object({ slot_id: MealSlotId, percent: z.int().min(0).max(100) }))
    .max(MAX_SLOTS)
    .refine((rows) => new Set(rows.map((row) => row.slot_id)).size === rows.length, "duplicate_ids"),
  /** The `updated_at` of the shares as read; null if there were none. */
  expected_updated_at: Timestamp.nullable(),
});
export type SetSlotSharesInput = z.input<typeof SetSlotSharesInput>;

/** F2a: who skips a slot of a day, or no longer does. */
export const SkipInput = z.object({ date: LocalDate, slot_id: MealSlotId, people: eaters });
export type SkipInput = z.input<typeof SkipInput>;

/** F14: where a new meal goes and who eats it. */
export const MealPlace = z.object({ date: LocalDate, slot_id: MealSlotId, people: eaters });
export type MealPlace = z.input<typeof MealPlace>;

export const SuggestBowlInput = MealPlace.extend({ template_id: RecipeTemplateId });
export type SuggestBowlInput = z.input<typeof SuggestBowlInput>;

/** Who eats and how much. What the meal is doesn't change: it is removed and added again. */
export const UpdateEntryInput = z.object({
  id: PlanEntryId,
  portions,
  /** Only for a `cook` entry. */
  extra_g: z.number().default(0),
  expected_updated_at: Timestamp,
});
export type UpdateEntryInput = z.input<typeof UpdateEntryInput>;

/**
 * F10a: who ate a meal of a day gone by, and how much. Nobody is allowed only for a meal marked cooked or eaten; one
 * that wasn't is removed instead.
 */
export const CorrectEntryInput = z.object({
  id: PlanEntryId,
  portions: z
    .array(PortionInput.pick({ person_id: true, grams: true }))
    .max(100)
    .refine((rows) => new Set(rows.map((row) => row.person_id)).size === rows.length, "duplicate_ids"),
  expected_updated_at: Timestamp,
});
export type CorrectEntryInput = z.input<typeof CorrectEntryInput>;

export const EntryIdInput = z.object({ id: PlanEntryId });
export type EntryIdInput = z.input<typeof EntryIdInput>;

/** Who ate a meal and how much; nobody is an empty list. */
export const Eaten = z
  .array(z.object({ person_id: PersonId, grams: z.number() }))
  .max(100)
  .refine((rows) => new Set(rows.map((row) => row.person_id)).size === rows.length, "duplicate_ids");

/** F3: what an automatic portion came to before a cook, which it then stays. */
export const SettledPortion = z.object({ entry_id: PlanEntryId, person_id: PersonId, grams: z.number().positive() });
export type SettledPortion = z.infer<typeof SettledPortion>;

/**
 * F8: a meal to be cooked as this cook, with who ate. `settled` are the automatic portions of this meal and of those
 * eaten from its batch, as `checkCooked` gave them before stock changed.
 */
export const CookedMealInput = z.object({ entry_id: PlanEntryId, cook_id: CookId, recipe_id: RecipeId, eaten: Eaten, plates_weighed: z.boolean().default(false), settled: z.array(SettledPortion).default([]) });
export type CookedMealInput = z.input<typeof CookedMealInput>;

export const CookedAsInput = z.object({ cook_id: CookId });
export type CookedAsInput = z.input<typeof CookedAsInput>;

/** F8: a meal of leftovers or of a food, eaten: what stock takes it under is the caller's new ID. */
export const EatenMealInput = z.object({ entry_id: PlanEntryId, eaten_id: CookId });
export type EatenMealInput = z.input<typeof EatenMealInput>;

/** What eating a meal takes: this much of this food, in g or ml. */
export const MealFood = z.object({ food_id: FoodId, amount: z.number() });
export type MealFood = z.infer<typeof MealFood>;

/** F5: the batches a meal on this date and slot can eat from. */
export const ListBatchesInput = z.object({ date: LocalDate, slot_id: MealSlotId });
export type ListBatchesInput = z.input<typeof ListBatchesInput>;

const amount = z.union([Grams, Millilitres]);

/** The household's slots and the version they are saved against. */
export const SlotsView = z.object({ slots: z.array(SlotRecord), updated_at: Timestamp });
export type SlotsView = z.infer<typeof SlotsView>;

export const SettingsView = z.object({ week_start: WeekDay, updated_at: Timestamp });
export type SettingsView = z.infer<typeof SettingsView>;

/**
 * F3a: a person's share of each slot there is, in its order. `percent` is null for a slot they haven't given one, and
 * for every slot when they have no shares; `updated_at` is null if nothing is saved.
 */
export const SlotShares = z.object({ shares: z.array(z.object({ slot_id: MealSlotId, percent: z.int().nullable() })), updated_at: Timestamp.nullable() });
export type SlotShares = z.infer<typeof SlotShares>;

/** A person's usual portion; `updated_at` null if never set. */
export const UsualPortion = z.object({ person_id: PersonId, grams: Grams.nullable(), updated_at: Timestamp.nullable() });
export type UsualPortion = z.infer<typeof UsualPortion>;

/** What a meal is called: a recipe's name, or a food's with what a product's name is formatted from. */
export const MealLabel = z.object({
  name: z.string(),
  brand: z.string().nullable(),
  /** A product's package size, in its measure. */
  package_size: amount.nullable(),
  measure: Measure,
  /** The recipe or food has been deleted since. */
  deleted: z.boolean(),
});
export type MealLabel = z.infer<typeof MealLabel>;

export const MissingFood = z.object({ food_id: FoodId, name: z.string() });
export type MissingFood = z.infer<typeof MissingFood>;

export const Meal = z.object({
  id: PlanEntryId,
  date: LocalDate,
  slot_id: MealSlotId,
  position: z.int(),
  kind: z.enum(["cook", "from_batch", "food"]),
  label: MealLabel,
  /** `cook`: its recipe. `from_batch`: the batch's. Null for a food. */
  recipe_id: RecipeId.nullable(),
  /** `cook`: its dish. `from_batch`: the dish it is eaten from. */
  dish_id: PlanDishId.nullable(),
  /** `from_batch`: the day the batch is cooked. */
  batch_date: LocalDate.nullable(),
  food_id: FoodId.nullable(),
  /** `cook`: what is made beyond its own portions, which later meals eat from first. */
  extra_g: Grams.nullable(),
  /** `cook`, F4: its portions, and the extra or what later meals eat from it, whichever is more. */
  batch_g: Grams.nullable(),
  /** `cook`: the portions of the later meals eaten from it. */
  later_g: Grams.nullable(),
  /** Whether it was marked cooked or eaten. */
  done: z.boolean(),
  /** `cook`: the cook it was marked as. `from_batch`: the batch's, which it can be eaten once there is one. */
  cook_id: CookId.nullable(),
  portions: z.array(PortionRecord.pick({ person_id: true, grams: true, origin: true })),
  /** F9: what stock can't cover; none if it can. Null when it isn't checked (past, done, eaten from a batch, no stock module). */
  missing: z.array(MissingFood).nullable(),
  /** E9a: a meal that cooks a pasted recipe not converted yet. It can't be cooked, and `missing` is null. */
  unconverted: z.boolean(),
  /** E9c: a meal that cooks a recipe AI converted and nobody has verified. Cooking it goes by the Convert page. */
  unverified: z.boolean(),
  updated_at: Timestamp,
});
export type Meal = z.infer<typeof Meal>;

export const WeekView = z.object({
  start: LocalDate,
  end: LocalDate,
  today: LocalDate,
  /** The rows: the household's slots, and removed ones that still have a meal this week. */
  slots: z.array(SlotRecord),
  /** By date, slot and position. */
  meals: z.array(Meal),
  /** F2a: the meals of these days that are skipped, by date, slot and person. */
  skips: z.array(SkipRecord.pick({ date: true, slot_id: true, person_id: true })),
});
export type WeekView = z.infer<typeof WeekView>;

/** F5: a planned batch to eat from. */
export const BatchOption = z.object({ dish_id: PlanDishId, date: LocalDate, slot_id: MealSlotId, recipe_id: RecipeId, label: MealLabel, left_g: Grams });
export type BatchOption = z.infer<typeof BatchOption>;

/** What the household's plan starts with. Only the host gives it, at a start. */
export const SetUpInput = z.object({
  /** The household's language, which the default slots are named in (L8). */
  locale: Locale,
  /** The household's country, which decides the usual first day of the week (L4). */
  country: z.string().regex(/^[A-Z]{2}$/u),
});
export type SetUpInput = z.input<typeof SetUpInput>;

/** F6: a week's nutrition, for each person who has it on. */
export const WeekNutritionView = z.object({
  start: LocalDate,
  end: LocalDate,
  /** How the person asking reads the figures. */
  reader: Totals.shape.reader,
  /** Who has nutrition on (A4). */
  person_ids: z.array(PersonId),
  /** Days gone by with nothing saved for a person: nothing is worked out for them (F10). */
  not_saved: z.array(z.object({ person_id: PersonId, date: LocalDate })),
  /** Each person's days that have a meal for them: from today on as they come to now, those gone by as they were saved. */
  days: z.array(DayTotals),
  /** The week of each person with such a day. */
  weeks: z.array(WeekTotals),
  /** The foods the figures name. */
  foods: z.array(z.object({ food_id: FoodId, label: MealLabel })),
});
export type WeekNutritionView = z.infer<typeof WeekNutritionView>;

/** F3: a meal being added or changed, for the portions it would get. Each person, with how their grams are set now. */
export const PreviewPortionsInput = z.object({
  date: LocalDate,
  slot_id: MealSlotId,
  /** The meal's ID, the one it will get when it is new. */
  entry_id: PlanEntryId,
  what: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("cook"), recipe_id: RecipeId }),
    z.object({ kind: z.literal("from_batch"), batch_dish_id: PlanDishId }),
    z.object({ kind: z.literal("food"), food_id: FoodId }),
    /** A template as filled in, which is no recipe yet (F14). */
    z.object({ kind: z.literal("bowl"), ...PrepareBowlInput.pick({ recipe_id: true, output_food_id: true, template_id: true, template_updated_at: true, parts: true }).shape }),
  ]),
  portions: z
    .array(z.object({ person_id: PersonId, grams: z.number().positive().nullable(), origin: PortionOrigin }))
    .max(100)
    .refine((rows) => new Set(rows.map((row) => row.person_id)).size === rows.length, "duplicate_ids"),
});
export type PreviewPortionsInput = z.input<typeof PreviewPortionsInput>;

/** F3: why a person's day can't be balanced: the first meal that lacks a value, and a food in it that does. */
export const Unbalanced = z.object({ date: LocalDate, slot_id: MealSlotId, food_id: FoodId, label: MealLabel, codes: z.array(TargetNutrient).min(1) });
export type Unbalanced = z.infer<typeof Unbalanced>;

export const PortionPreview = z.object({
  people: z.array(
    z.object({
      person_id: PersonId,
      /** Whether this meal's portion can be automatic for them: they have nutrition on and an energy target, and the meal can be sized. */
      capable: z.boolean(),
      /** What it comes to, when it was asked as automatic and the day can be balanced. */
      grams: z.number().positive().nullable(),
      /** Set when it was asked as automatic and can't be worked out; only for someone with nutrition on (A4). */
      unbalanced: Unbalanced.nullable(),
    }),
  ),
});
export type PortionPreview = z.infer<typeof PortionPreview>;

/** F10: a day that has ended. Only the host's workflows ask; not routes. */
export const DayInput = z.object({ date: LocalDate });
export type DayInput = z.input<typeof DayInput>;

/** F10: a day's meals as they were eaten, and what each person skipped of it. */
export const DayToSave = z.object({
  entries: z.array(
    z.object({
      entry_id: PlanEntryId,
      served: Served,
      /** In grams, or ml for a liquid food; anyone with none is left out. */
      portions: z.array(z.object({ person_id: PersonId, grams: z.number().positive(), plate_weighed: z.boolean() })),
    }),
  ),
  skipped: z.array(z.object({ person_id: PersonId, skipped_share: z.number().min(0).max(1), skipped_meals: z.int().nonnegative() })),
});
export type DayToSave = z.infer<typeof DayToSave>;

/** Which of these cooks a meal dated `from` or later is eaten from. */
export const CooksToComeInput = z.object({ from: LocalDate, among: z.array(CookId) });
export type CooksToComeInput = z.input<typeof CooksToComeInput>;
