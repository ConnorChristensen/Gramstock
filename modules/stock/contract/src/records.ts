// Stock's tables as Zod schemas (docs/features/c-expiry-defaults/erd.md and d-stock/erd.md): what a
// storage adapter keeps and what the module reads back. Fields are snake_case as in the ERD.
// Only what is built exists: no shelf-life reference table yet (so no `reference_id`, `origin` or `confirmed`
// on the household's settings). Every row has created_at / updated_at (ERD rule 6.4).
import { z } from "zod";
import { Grams } from "@gramstock/shared/amounts/gram";
import { Millilitres } from "@gramstock/shared/amounts/millilitre";
import { LocalDate, Timestamp } from "@gramstock/shared/dates";
import { CookId, FoodId, MovementId, PackageId, PersonId, ShortfallId, UnknownScanId } from "@gramstock/shared/ids";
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

/** What a movement records. `deduct` is cooking's; `undo` reverses one earlier movement. `set_amount` and `set_date` are corrections by hand (D18). */
export const MovementKind = z.enum(["add", "deduct", "open", "freeze", "thaw", "set_amount", "set_date", "remove", "undo"]);
export type MovementKind = z.infer<typeof MovementKind>;

/** C4: which end of a shelf-life range the household uses. Kept now, used once the reference table exists. */
export const Caution = z.enum(["cautious", "typical", "relaxed"]);
export type Caution = z.infer<typeof Caution>;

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
  /** `add`: the size; `deduct`: the amount taken; `remove`: the amount still on the package, which is the drift this scan-out corrected; `set_amount`: the amount it had before. */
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

/** stock_food_shelf_life (C): the household's settings for one food, product or category. A field left null is unset, which means inherit (B6). */
export const FoodShelfLifeRecord = z.object({
  food_id: FoodId,
  date_type: DateType.nullable(),
  sealed_days: ShelfLifeDays.nullable(),
  opened_days: ShelfLifeDays.nullable(),
  frozen_days: ShelfLifeDays.nullable(),
  thawed_days: ShelfLifeDays.nullable(),
  usually_frozen: z.boolean().nullable(),
  created_at: Timestamp,
  updated_at: Timestamp,
});
export type FoodShelfLifeRecord = z.infer<typeof FoodShelfLifeRecord>;

/** stock_household_settings (C4). A household with no row has the defaults. */
export const HouseholdSettingsRecord = z.object({
  caution: Caution,
  /** D14: the local time of the daily expiry reminder; null for none. */
  reminder_time: ReminderTime.nullable(),
  /** C6: the order a full printed date is typed in. */
  printed_date_order: DateOrder,
  created_at: Timestamp,
  updated_at: Timestamp,
});
export type HouseholdSettingsRecord = z.infer<typeof HouseholdSettingsRecord>;

/** stock_untracked_food (B9a): a food never kept in stock. Set per food, not inherited. */
export const UntrackedFoodRecord = z.object({
  food_id: FoodId,
  created_at: Timestamp,
  updated_at: Timestamp,
});
export type UntrackedFoodRecord = z.infer<typeof UntrackedFoodRecord>;

/** The catalog's setting key for the household's picks between categories that disagree about shelf life (C ERD). */
export const SHELF_LIFE_SETTING_KEY = "stock.shelf_life";
