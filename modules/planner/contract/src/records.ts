// The planner tables as Zod schemas (docs/features/f-week-planner/erd.md): what a storage adapter keeps and what
// the module reads back. Amounts are whole thousandths of a gram or millilitre. Every row has created_at / updated_at (ERD rule 6.4).
import { z } from "zod";
import { Grams } from "@gramstock/shared/amounts/gram";
import { Millilitres } from "@gramstock/shared/amounts/millilitre";
import { LocalDate, Timestamp } from "@gramstock/shared/dates";
import { CookId, FoodId, MealSlotId, PersonId, PlanDishId, PlanEntryId, RecipeId } from "@gramstock/shared/ids";
import { normalizeText } from "@gramstock/shared/text";

/** A meal slot's name: the household's own text, in any script (L13). */
export const SlotName = z
  .string()
  .transform((text) => normalizeText(text).trim())
  .pipe(z.string().min(1).max(40))
  .brand<"SlotName">();
export type SlotName = z.infer<typeof SlotName>;

export const WeekDay = z.enum(["mon", "tue", "wed", "thu", "fri", "sat", "sun"]);
export type WeekDay = z.infer<typeof WeekDay>;

const amount = z.union([Grams, Millilitres]);

/** planner_slot */
export const SlotRecord = z.object({
  id: MealSlotId,
  name: SlotName,
  /** From 0, the order of the rows of the week. */
  position: z.int().min(0),
  /** Set when removed: meals planned in it stay. */
  archived_at: Timestamp.nullable(),
  created_at: Timestamp,
  updated_at: Timestamp,
});
export type SlotRecord = z.infer<typeof SlotRecord>;

export const EntryKind = z.enum(["cook", "from_batch", "food"]);
export type EntryKind = z.infer<typeof EntryKind>;

/** planner_entry: one meal on the plan. */
export const EntryRecord = z.object({
  id: PlanEntryId,
  date: LocalDate,
  slot_id: MealSlotId,
  /** The order within the date and slot, from 0; gaps are fine. */
  position: z.int().min(0),
  kind: EntryKind,
  /** `from_batch` only: the dish of an earlier `cook` entry (F5). */
  batch_dish_id: PlanDishId.nullable(),
  /** `food` only. */
  food_id: FoodId.nullable(),
  /** A `from_batch` or `food` entry marked eaten; a `cook` entry says so on its dishes. */
  done_at: Timestamp.nullable(),
  /** Set with `done_at`: what stock took the grams under, and puts them back under (F8a). */
  eaten_id: CookId.nullable(),
  created_at: Timestamp,
  updated_at: Timestamp,
});
export type EntryRecord = z.infer<typeof EntryRecord>;

/** planner_dish: what a `cook` entry cooks. One, until one person's swap makes a second (F14). */
export const DishRecord = z.object({
  id: PlanDishId,
  entry_id: PlanEntryId,
  recipe_id: RecipeId,
  /** Made beyond the portions, to keep (F4), in grams. */
  extra_g: Grams,
  /** Set when marked cooked (F8). */
  cook_id: CookId.nullable(),
  created_at: Timestamp,
  updated_at: Timestamp,
});
export type DishRecord = z.infer<typeof DishRecord>;

/**
 * F3: whether the grams were typed, are the person's usual portion (or a template's amount), or are worked out from
 * their targets each time the plan is read; the stored grams are then those it last came to when saved.
 */
export const PortionOrigin = z.enum(["manual", "default", "auto"]);
export type PortionOrigin = z.infer<typeof PortionOrigin>;

/** planner_portion: who eats a meal, and how much (F2, F3). */
export const PortionRecord = z.object({
  entry_id: PlanEntryId,
  person_id: PersonId,
  /** The dish of a `cook` entry; null for the other kinds. */
  dish_id: PlanDishId.nullable(),
  grams: amount,
  origin: PortionOrigin,
  /** F11: the plate was weighed when the meal was cooked, not eyeballed. */
  plate_weighed: z.boolean().default(false),
  created_at: Timestamp,
  updated_at: Timestamp,
});
export type PortionRecord = z.infer<typeof PortionRecord>;

/** planner_slot_share: the part of their day a person gives a slot (F3a). */
export const SlotShareRecord = z.object({
  person_id: PersonId,
  slot_id: MealSlotId,
  percent: z.int().min(0).max(100),
  created_at: Timestamp,
  updated_at: Timestamp,
});
export type SlotShareRecord = z.infer<typeof SlotShareRecord>;

/** planner_skip: a meal a person eats but doesn't log (F2a). */
export const SkipRecord = z.object({
  date: LocalDate,
  slot_id: MealSlotId,
  person_id: PersonId,
  created_at: Timestamp,
  updated_at: Timestamp,
});
export type SkipRecord = z.infer<typeof SkipRecord>;

/** planner_household_settings: one row per instance. */
export const HouseholdSettingsRecord = z.object({
  week_start: WeekDay,
  created_at: Timestamp,
  updated_at: Timestamp,
});
export type HouseholdSettingsRecord = z.infer<typeof HouseholdSettingsRecord>;

/** planner_person_settings */
export const PersonSettingsRecord = z.object({
  person_id: PersonId,
  /** The usual portion, in grams; null when none is set. */
  default_portion_g: Grams.nullable(),
  created_at: Timestamp,
  updated_at: Timestamp,
});
export type PersonSettingsRecord = z.infer<typeof PersonSettingsRecord>;
