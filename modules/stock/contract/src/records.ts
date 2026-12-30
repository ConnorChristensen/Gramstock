// Stock's tables as Zod schemas (docs/features/c-expiry-defaults/erd.md and d-stock/erd.md): what a
// storage adapter keeps and what the module reads back. Fields are snake_case as in the ERD.
// Only what is built exists: no shelf-life reference table yet (so no `reference_id`, `origin` or `confirmed`
// on the household's settings). Every row has created_at / updated_at (ERD rule 6.4).
import { z } from "zod";
import { Grams } from "@gramstock/shared/amounts/gram";
import { Millilitres } from "@gramstock/shared/amounts/millilitre";
import { LocalDate, Timestamp } from "@gramstock/shared/dates";
import { CookId, FoodId, KeepStockedId, MovementId, PackageId, PersonId, ShelfLifeId, ShortfallId, UnknownScanId } from "@gramstock/shared/ids";
import { DateOrder } from "@gramstock/shared/printed-date";

/** An amount of a package, in thousandths of the product's measure: grams for a food in g, millilitres for one in ml. */
export const PackageAmount = z.union([Grams, Millilitres]);
export type PackageAmount = z.infer<typeof PackageAmount>;

/**
 * C1: a food's date type. **Best before** is quality (past it the package is overdue, usually still fine),
 * **use by** is safety (past it the package is expired), **none** is "doesn't expire": packages have no date.
 */
export const DateType = z.enum(["best_before", "use_by", "none"]);
export type DateType = z.infer<typeof DateType>;

/** C6: a date typed from the package always wins over the default. */
export const DateOrigin = z.enum(["default", "printed"]);
export type DateOrigin = z.infer<typeof DateOrigin>;

export const AddedVia = z.enum(["scan", "manual", "shopping", "cook"]);
export type AddedVia = z.infer<typeof AddedVia>;

/** D9: a package leaves stock used up or binned (thrown away). */
export const RemovedAs = z.enum(["used_up", "binned"]);
export type RemovedAs = z.infer<typeof RemovedAs>;

/** What a movement records. `deduct` is cooking's; `undo` reverses one earlier movement. `set_amount` and `set_date` are corrections by hand (D18); `set_size` follows a product's corrected package size. */
export const MovementKind = z.enum(["add", "deduct", "open", "freeze", "thaw", "set_amount", "set_size", "set_date", "remove", "undo"]);
export type MovementKind = z.infer<typeof MovementKind>;

/** A shelf life in whole days, from 0 (use today) to 100 years, so no date it makes is out of range. */
export const ShelfLifeDays = z.int().min(0).max(36_500);
export type ShelfLifeDays = z.infer<typeof ShelfLifeDays>;

/** A local time of day as `HH:MM`, 24 hours. */
export const ReminderTime = z.string().regex(/^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/u);
export type ReminderTime = z.infer<typeof ReminderTime>;

/** stock_package (D). A package is a fact; totals are computed from live packages. */
export const PackageRecord = z.object({
  id: PackageId,
  /** Must be a product of the catalog. */
  product_id: FoodId,
  /** The full amount when added. */
  size: PackageAmount,
  /** 0 or more, never negative (D11). 0 and not removed is "probably empty" (D10). */
  remaining: PackageAmount,
  /** Null while sealed. */
  opened_at: Timestamp.nullable(),
  frozen: z.boolean(),
  /** Set while frozen, and kept after a thaw as history. */
  frozen_at: Timestamp.nullable(),
  /** Set by a thaw; cleared when the package is frozen again. */
  thawed_at: Timestamp.nullable(),
  /** The best-before or use-by date, by the product's date type. Null exactly when the date type is `none`, or when no date could be worked out and none was typed (refused when adding). */
  date: LocalDate.nullable(),
  date_origin: DateOrigin,
  added_via: AddedVia,
  /** The cook these leftovers are from (D12); null for any other package. */
  cook_id: CookId.nullable(),
  /** Set when scanned or tapped out (D8). */
  removed_at: Timestamp.nullable(),
  removed_as: RemovedAs.nullable(),
  created_at: Timestamp,
  updated_at: Timestamp,
});
export type PackageRecord = z.infer<typeof PackageRecord>;

/** stock_movement (D): the log. Append-only; `updated_at` equals `created_at`. */
export const MovementRecord = z.object({
  id: MovementId,
  package_id: PackageId,
  kind: MovementKind,
  /** For `undo`: the movement it reverses. */
  reverses_id: MovementId.nullable(),
  /** `add`: the size; `deduct`: the amount taken; `remove`: the amount still on the package, which is the drift this scan-out corrected; `set_amount`: the amount it had before; `set_size`: the size it had before. */
  amount: PackageAmount.nullable(),
  /** The cook that made this movement, or that undid it. */
  cook_id: CookId.nullable(),
  person_id: PersonId.nullable(),
  occurred_at: Timestamp,
  /** For `open`, `freeze`, `thaw` and `set_date`: the package's date before the change. */
  previous_date: LocalDate.nullable(),
  /** With `previous_date`: where that date came from, so that undoing a cook's opening restores it. Null on older movements. */
  previous_date_origin: DateOrigin.nullable(),
  created_at: Timestamp,
  updated_at: Timestamp,
});
export type MovementRecord = z.infer<typeof MovementRecord>;

/** stock_shortfall (D11): a deduction needed more than was in stock. While unresolved, the food shows "check stock". */
export const ShortfallRecord = z.object({
  id: ShortfallId,
  /** The product or category asked for. */
  food_id: FoodId,
  /** How much was missing, in the food's measure. */
  amount: PackageAmount,
  cook_id: CookId.nullable(),
  occurred_at: Timestamp,
  /** Set when the food is scanned in, or the cook is undone. */
  resolved_at: Timestamp.nullable(),
  created_at: Timestamp,
  updated_at: Timestamp,
});
export type ShortfallRecord = z.infer<typeof ShortfallRecord>;

/** stock_unknown_scan (D16): an unknown barcode scanned in, kept so every device can show it among the last hour's scans. */
export const UnknownScanRecord = z.object({
  id: UnknownScanId,
  barcode: z.string(),
  person_id: PersonId.nullable(),
  occurred_at: Timestamp,
  created_at: Timestamp,
  updated_at: Timestamp,
});
export type UnknownScanRecord = z.infer<typeof UnknownScanRecord>;

/** C2: the unit a length is typed and shown in. A month is 30 days and a year 365. */
export const ShelfLifeUnit = z.enum(["day", "month", "year"]);
export type ShelfLifeUnit = z.infer<typeof ShelfLifeUnit>;

export const UNIT_DAYS: Readonly<Record<ShelfLifeUnit, number>> = { day: 1, month: 30, year: 365 };

/**
 * stock_shelf_life (C): a named shelf life of the household, or one product's own values. Exactly one of `name` and `only_for`
 * is set. A length's unit is set exactly when its days are.
 */
export const ShelfLifeRecord = z.object({
  id: ShelfLifeId,
  name: z.string().nullable(),
  only_for: FoodId.nullable(),
  date_type: DateType,
  sealed_days: ShelfLifeDays.nullable(),
  opened_days: ShelfLifeDays.nullable(),
  frozen_days: ShelfLifeDays.nullable(),
  thawed_days: ShelfLifeDays.nullable(),
  sealed_unit: ShelfLifeUnit.nullable(),
  opened_unit: ShelfLifeUnit.nullable(),
  frozen_unit: ShelfLifeUnit.nullable(),
  thawed_unit: ShelfLifeUnit.nullable(),
  usually_frozen: z.boolean(),
  created_at: Timestamp,
  updated_at: Timestamp,
});
export type ShelfLifeRecord = z.infer<typeof ShelfLifeRecord>;

/** What the date asked for each time means. */
export const AskedDateType = z.enum(["best_before", "use_by"]);
export type AskedDateType = z.infer<typeof AskedDateType>;

/**
 * stock_food_shelf_life (C): what one product picked. Exactly one of `shelf_life_id` and `date_type` is set: with a date type
 * the date is asked for each time. A product with no row is asked too, best before.
 */
export const FoodShelfLifeRecord = z.object({
  food_id: FoodId,
  shelf_life_id: ShelfLifeId.nullable(),
  date_type: AskedDateType.nullable(),
  created_at: Timestamp,
  updated_at: Timestamp,
});
export type FoodShelfLifeRecord = z.infer<typeof FoodShelfLifeRecord>;

/** D14: how many days before its date a package is expiring soon. */
export const ExpiringSoonDays = z.int().min(0).max(365);
export type ExpiringSoonDays = z.infer<typeof ExpiringSoonDays>;

/** What a household that never changed it has (D14). */
export const DEFAULT_EXPIRING_SOON_DAYS = 7;

/** stock_household_settings (C4). A household with no row has the defaults. */
export const HouseholdSettingsRecord = z.object({
  /** D14: the local time of the daily expiry reminder; null for none. */
  reminder_time: ReminderTime.nullable(),
  /** C6: the order a full printed date is typed in. */
  printed_date_order: DateOrder,
  expiring_soon_days: ExpiringSoonDays,
  /** E5a: the shelf life a new dish gets; null until the first one, and again once that shelf life is deleted. */
  leftovers_shelf_life_id: ShelfLifeId.nullable(),
  created_at: Timestamp,
  updated_at: Timestamp,
});
export type HouseholdSettingsRecord = z.infer<typeof HouseholdSettingsRecord>;

/** stock_keep_stocked (B9): the least of a category the household wants at home. */
export const KeepStockedRecord = z.object({
  id: KeepStockedId,
  /** A category; at most one row per food. */
  food_id: FoodId,
  /** In the category's measure, above 0. */
  min_amount: PackageAmount,
  created_at: Timestamp,
  updated_at: Timestamp,
});
export type KeepStockedRecord = z.infer<typeof KeepStockedRecord>;

/** stock_untracked_food (B9a): a food never kept in stock. Set per food, not inherited. */
export const UntrackedFoodRecord = z.object({
  food_id: FoodId,
  created_at: Timestamp,
  updated_at: Timestamp,
});
export type UntrackedFoodRecord = z.infer<typeof UntrackedFoodRecord>;
