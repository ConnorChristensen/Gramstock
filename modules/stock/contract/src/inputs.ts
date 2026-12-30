// What callers send stock and what it returns, as Zod schemas. The module parses every input with these
// before using it. Optional fields are optional on input and always present on output.
// Amounts a caller sends are plain numbers in g or ml with at most 3 decimals (ERD section 9); the module
// turns them into the unit of the product's measure and refuses anything else. Dates are `LocalDate`s:
// a date typed from a package is read by `parsePrintedDate` in shared/ before it gets here (C6).
import { z } from "zod";
import { LocalDate, Timestamp } from "@gramstock/shared/dates";
import { CookId, FoodId, MovementId, PackageId, ShelfLifeId, UnknownScanId } from "@gramstock/shared/ids";
import { Measure } from "@gramstock/shared/amounts/shared";
import { DateOrder } from "@gramstock/shared/printed-date";
import { ExpiringSoonDays,
  DateOrigin,
  DateType,
  PackageAmount,
  PackageRecord,
  RemovedAs,
  ReminderTime,
  AskedDateType,
  ShelfLifeRecord,
  ShelfLifeUnit,
} from "./records.ts";

/** C2a: the products to see the picks of. */
export const MostPickedShelfLifeInput = z.object({ product_ids: z.array(FoodId).max(10_000) });
export type MostPickedShelfLifeInput = z.input<typeof MostPickedShelfLifeInput>;

/** C2a: the named shelf life most of those products picked, and which did; null when none picked one, or on a tie. */
export const MostPickedShelfLife = z.object({ picked: z.object({ shelf_life_id: ShelfLifeId, product_ids: z.array(FoodId) }).nullable() });
export type MostPickedShelfLife = z.infer<typeof MostPickedShelfLife>;

export const FoodIdInput = z.object({ food_id: FoodId });
export type FoodIdInput = z.input<typeof FoodIdInput>;

/** A length as typed: a whole number above 0 of a unit. */
export const ShelfLifeLength = z.object({ amount: z.int().min(1).max(36_500), unit: ShelfLifeUnit });
export type ShelfLifeLength = z.infer<typeof ShelfLifeLength>;

/**
 * C2: how a food keeps. A length left out isn't set. One that doesn't expire (`none`) keeps no lengths, and any other needs at
 * least one (`shelf_life_without_length`).
 */
export const ShelfLifeValues = z.object({
  date_type: DateType,
  sealed: ShelfLifeLength.nullable().default(null),
  opened: ShelfLifeLength.nullable().default(null),
  frozen: ShelfLifeLength.nullable().default(null),
  thawed: ShelfLifeLength.nullable().default(null),
  usually_frozen: z.boolean().default(false),
});
export type ShelfLifeValues = z.input<typeof ShelfLifeValues>;

/** C2: a name is kept as typed, without surrounding space. */
export const ShelfLifeName = z.string().trim().min(1).max(200);

export const CreateShelfLifeInput = ShelfLifeValues.extend({ id: ShelfLifeId, name: ShelfLifeName });
export type CreateShelfLifeInput = z.input<typeof CreateShelfLifeInput>;

/** Replaces the name and every value, checked with `expected_updated_at` (ERD rule 6.12). */
export const UpdateShelfLifeInput = CreateShelfLifeInput.extend({ expected_updated_at: Timestamp });
export type UpdateShelfLifeInput = z.input<typeof UpdateShelfLifeInput>;

/** C2b: what the products of a deleted shelf life use instead. Needed only if products use it. */
export const DeleteShelfLifeInput = z.object({
  id: ShelfLifeId,
  replace: z
    .discriminatedUnion("kind", [
      z.object({ kind: z.literal("shelf_life"), shelf_life_id: ShelfLifeId }),
      /** The same values, as each product's own. */
      z.object({ kind: z.literal("own") }),
      /** Ask for the date each time, with the date type they had (best before if they didn't expire). */
      z.object({ kind: z.literal("ask") }),
    ])
    .nullable()
    .default(null),
});
export type DeleteShelfLifeInput = z.input<typeof DeleteShelfLifeInput>;

/** A named shelf life with the products that use it, deleted ones left out. */
export const ShelfLifeListItem = ShelfLifeRecord.extend({ products: z.array(FoodId) });
export type ShelfLifeListItem = z.infer<typeof ShelfLifeListItem>;

/** C2: what one product picks. `expected_updated_at` is the one `effectiveShelfLife` gave. */
export const SetFoodShelfLifeInput = z.object({
  food_id: FoodId,
  expected_updated_at: Timestamp.nullable(),
  pick: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("shelf_life"), shelf_life_id: ShelfLifeId }),
    z.object({ kind: z.literal("ask"), date_type: AskedDateType }),
    /** Values for this product only. */
    z.object({ kind: z.literal("own"), values: ShelfLifeValues }),
  ]),
});
export type SetFoodShelfLifeInput = z.input<typeof SetFoodShelfLifeInput>;

/** C1, C2: what a product picked, with the values its dates are worked out from. */
export const ShelfLifeView = z.object({
  food_id: FoodId,
  pick: z.enum(["shelf_life", "own", "ask"]),
  /** Null when the date is asked for each time. */
  shelf_life: ShelfLifeRecord.nullable(),
  date_type: DateType,
  /** When the pick was saved; null for a product that never picked. */
  updated_at: Timestamp.nullable(),
});
export type ShelfLifeView = z.infer<typeof ShelfLifeView>;

/** C4: the household's stock settings. A household that never changed them has `updated_at` null and the defaults. */
export const HouseholdSettingsView = z.object({
  reminder_time: ReminderTime.nullable(),
  /** C6: the order a full printed date is typed in; `dmy` until the household changes it. */
  printed_date_order: DateOrder,
  /** D14: 7 until the household changes it. */
  expiring_soon_days: ExpiringSoonDays,
  updated_at: Timestamp.nullable(),
});
export type HouseholdSettingsView = z.infer<typeof HouseholdSettingsView>;

export const UpdateHouseholdSettingsInput = z.object({
  /** The `updated_at` the caller read, or null if the household had no settings yet. */
  expected_updated_at: Timestamp.nullable(),
  reminder_time: ReminderTime.nullable().default(null),
  printed_date_order: DateOrder,
  expiring_soon_days: ExpiringSoonDays,
});
export type UpdateHouseholdSettingsInput = z.input<typeof UpdateHouseholdSettingsInput>;

/** B9a: mark a food as never kept in stock, or put it back. Repeating it changes nothing. */
export const SetNotStockedInput = z.object({ food_id: FoodId, not_stocked: z.boolean() });
export type SetNotStockedInput = z.input<typeof SetNotStockedInput>;

export const KeepStockedInput = z.object({ food_id: FoodId });
export type KeepStockedInput = z.input<typeof KeepStockedInput>;

/** B9: a category's minimum in its measure; null takes it away. `expected_updated_at` is the one `keepStocked` gave. */
export const SetKeepStockedInput = z.object({
  food_id: FoodId,
  min_amount: z.number().nullable(),
  expected_updated_at: Timestamp.nullable(),
});
export type SetKeepStockedInput = z.input<typeof SetKeepStockedInput>;

/** Both null for a category without a minimum. */
export const KeepStockedView = z.object({ food_id: FoodId, min_amount: PackageAmount.nullable(), updated_at: Timestamp.nullable() });
export type KeepStockedView = z.infer<typeof KeepStockedView>;

/** G3: a category that has less than its minimum. */
export const BelowMinimum = z.object({ food_id: FoodId, measure: Measure, min_amount: PackageAmount, amount: PackageAmount });
export type BelowMinimum = z.infer<typeof BelowMinimum>;

/** The most packages one call adds. */
export const MAX_PACKAGES_PER_CALL = 100;

const PackageIds = z
  .array(PackageId)
  .min(1)
  .max(MAX_PACKAGES_PER_CALL)
  .refine((ids) => new Set(ids).size === ids.length, "duplicate_ids");

/**
 * D1: adds packages of a product, each with the ID the caller chose, so sending the same request twice
 * changes nothing (ERD rule 6.8). Each package gets the product's package size as its size and remaining
 * amount. A **loose** product has no package size: `amount` (g or ml) is required and becomes the size.
 * `date` is the date printed on the package (C6); without it the default for the package's state is used.
 * `frozen` says whether they go straight into the freezer (D1); null takes the product's default (B6).
 * A cook's leftovers (D12) are added with `added_via` "cook" and its `cook_id`.
 */
export const AddPackagesInput = z
  .object({
    ids: PackageIds,
    product_id: FoodId,
    amount: z.number().nullable().default(null),
    date: LocalDate.nullable().default(null),
    frozen: z.boolean().nullable().default(null),
    added_via: z.enum(["manual", "shopping", "cook"]).default("manual"),
    cook_id: CookId.nullable().default(null),
    /** A cook's leftovers only (D12): `date` is the default shown when the cook was confirmed, not one typed, so it is kept as a default. */
    date_is_default: z.boolean().default(false),
  })
  .refine((input) => (input.added_via === "cook") === (input.cook_id !== null), { path: ["cook_id"], error: "cook_id_and_added_via_differ" })
  .refine((input) => !input.date_is_default || (input.added_via === "cook" && input.date !== null), { path: ["date_is_default"], error: "only_for_a_cooks_date" });
export type AddPackagesInput = z.input<typeof AddPackagesInput>;

/** D1, B3: scans a barcode in, adding one package with the ID the caller chose. */
export const ScanInInput = z.object({
  barcode: z.string(),
  id: PackageId,
  amount: z.number().nullable().default(null),
  date: LocalDate.nullable().default(null),
});
export type ScanInInput = z.input<typeof ScanInInput>;

/** An action on one package: the caller's movement ID makes sending it twice change nothing. */
export const PackageActionInput = z.object({ movement_id: MovementId, package_id: PackageId });
export type PackageActionInput = z.input<typeof PackageActionInput>;

/** D18: the amount left in one package, typed by hand, in g or ml by the product's measure. */
export const SetPackageAmountInput = z.object({ movement_id: MovementId, package_id: PackageId, amount: z.number() });
export type SetPackageAmountInput = z.input<typeof SetPackageAmountInput>;

/** D18: the date of one package, as printed on it. */
export const SetPackageDateInput = z.object({ movement_id: MovementId, package_id: PackageId, date: LocalDate });
export type SetPackageDateInput = z.input<typeof SetPackageDateInput>;

/** D8, D9: taps one package out, whatever amount is left on it. */
export const RemovePackageInput = z.object({
  movement_id: MovementId,
  package_id: PackageId,
  removed_as: RemovedAs.default("used_up"),
});
export type RemovePackageInput = z.input<typeof RemovePackageInput>;

/** D8, D9, D10: scans a product out: removes the package the deductions would draw from next. */
export const ScanOutInput = z.object({
  movement_id: MovementId,
  product_id: FoodId,
  removed_as: RemovedAs.default("used_up"),
});
export type ScanOutInput = z.input<typeof ScanOutInput>;

/** D16: takes back a package that was added by mistake. */
export const UndoAddInput = z.object({ movement_id: MovementId, package_id: PackageId });
export type UndoAddInput = z.input<typeof UndoAddInput>;

/** D16: an unknown barcode was scanned in. The caller chooses the ID, so sending it twice records it once. */
export const RecordUnknownScanInput = z.object({ id: UnknownScanId, barcode: z.string().regex(/^\S{1,64}$/u) });
export type RecordUnknownScanInput = z.input<typeof RecordUnknownScanInput>;

/** D16: one line of the last hour's scans. */
export const RecentScan = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("package"),
    package: PackageRecord,
    added_at: Timestamp,
    /** What the package's date means, read from the product now; null if unknown. */
    date_type: DateType.nullable(),
    /** Whether `undoAdd` would still take it back. */
    can_undo: z.boolean(),
  }),
  z.object({ kind: z.literal("unknown"), id: UnknownScanId, barcode: z.string(), scanned_at: Timestamp }),
]);
export type RecentScan = z.infer<typeof RecentScan>;

/** D16: newest first. `now` is the host's clock, so "2 min ago" doesn't depend on the device's. */
export const RecentScans = z.object({ now: Timestamp, items: z.array(RecentScan) });
export type RecentScans = z.infer<typeof RecentScans>;

/** D13: the packages of one product, or of every product when `product_id` is null; removed ones only if asked. */
export const ListPackagesInput = z.object({
  product_id: FoodId.nullable().default(null),
  include_removed: z.boolean().default(false),
});
export type ListPackagesInput = z.input<typeof ListPackagesInput>;

export const PackageIdInput = z.object({ package_id: PackageId });
export type PackageIdInput = z.input<typeof PackageIdInput>;

export const InStockProductsInput = z.object({ among: z.array(FoodId).max(10_000) });
export type InStockProductsInput = z.input<typeof InStockProductsInput>;

export const LiveCooksInput = z.object({ among: z.array(CookId).max(100_000) });
export type LiveCooksInput = z.input<typeof LiveCooksInput>;

/** B9a: the food is never kept in stock: always available, never deducted or bought. */
export const NotStockedView = z.object({ status: z.literal("not_stocked"), food_id: FoodId });

/** What a stocked food has: the sum of its live, non-empty packages. */
export const StockedView = z.object({
  status: z.literal("stocked"),
  food_id: FoodId,
  /** The unit of `amount`: the food's own measure. */
  measure: Measure,
  /** The sum of the remaining amounts of every live, non-empty package of the food, or of every product inside a category, each once. */
  amount: PackageAmount,
  /** How many such packages. */
  packages: z.int(),
  /** D10: packages at 0 that are waiting for a scan-out. They are not in `amount` or `packages`. */
  probably_empty: z.int(),
  /**
   * What makes up `amount`, by product: a product's is itself, a category's are the products inside it, and
   * one with nothing is left out. A caller asking for a product and a category holding it needs this to tell
   * that they draw on the same packages (E8). `frozen` is the part in frozen packages. `amount` and `frozen` are in
   * the food's measure, `own_amount` is `amount` in the product's own, the same unless converted by density (B8).
   */
  holdings: z.array(z.object({ product_id: FoodId, amount: PackageAmount, frozen: PackageAmount, own_amount: PackageAmount })),
});

/** D4: a product's or category's stock, or "not stocked" (B9a). */
export const AvailableView = z.discriminatedUnion("status", [NotStockedView, StockedView]);
export type AvailableView = z.infer<typeof AvailableView>;

/** The most foods one cook deducts, and the most packages: a recipe has at most 500 ingredients. */
const MAX_DEDUCTIONS = 2_000;

/** Several foods at once. */
export const AvailableManyInput = z.object({
  food_ids: z.array(FoodId).max(10_000),
  /** Which packages count, by their date (C1, D7a, E8): all of them, all but the expired, or only those not past their date. */
  dates: z.enum(["any", "not_expired", "in_date"]).default("any"),
  /** Packages that don't count, whatever their date: those the person won't use (D7a). */
  without: z.array(PackageId).max(MAX_DEDUCTIONS).default([]),
});
export type AvailableManyInput = z.input<typeof AvailableManyInput>;

/** D14: how a package stands against its date. */
export const ExpiryStatus = z.enum([
  /** Use-by date passed: bin it (C1). */
  "expired",
  /** Best-before date passed: usually still fine, check it (C1). */
  "overdue",
  /** Due today or within the asked-for days. */
  "expiring_soon",
]);
export type ExpiryStatus = z.infer<typeof ExpiryStatus>;

export const ExpiryItem = z.object({
  package: PackageRecord,
  status: ExpiryStatus,
  date_type: DateType,
  /** Whole days from today to the package's date: negative once it has passed. */
  days_left: z.int(),
});
export type ExpiryItem = z.infer<typeof ExpiryItem>;

/** Without `within_days`, the household's own number (D14). */
export const ExpiryListInput = z.object({ within_days: ExpiringSoonDays.optional() });
export type ExpiryListInput = z.input<typeof ExpiryListInput>;

/** D14: live, non-empty packages whose date has passed or comes within `within_days`, oldest date first. Packages with no date never appear. */
export const ExpiryList = z.object({ today: LocalDate, items: z.array(ExpiryItem) });
export type ExpiryList = z.infer<typeof ExpiryList>;

/**
 * F8: what a batch needs. A food named twice is added up. An `optional` line is shared out after every required
 * one, and what stock can't cover of it is no shortfall (D11).
 */
export const PlanDeductionsInput = z.object({
  lines: z.array(z.object({ food_id: FoodId, amount: z.number(), optional: z.boolean().default(false) })).max(MAX_DEDUCTIONS),
  /** D7a: packages the person won't use, which nothing is taken from. */
  without: z.array(PackageId).max(MAX_DEDUCTIONS).default([]),
});
export type PlanDeductionsInput = z.input<typeof PlanDeductionsInput>;

/** C1: what the date a package is past means: use-by (bin it) or best-before (check it). */
export const PastDate = z.enum(["expired", "overdue"]);
export type PastDate = z.infer<typeof PastDate>;

/** F14: several foods as they will stand on a day to come. */
export const AvailableOnInput = z.object({ food_ids: z.array(FoodId).max(10_000), on: LocalDate });
export type AvailableOnInput = z.input<typeof AvailableOnInput>;

/** What one package holds, for a caller that needs to know which food is to be eaten first. */
export const Lot = z.object({
  product_id: FoodId,
  /** In the product's own measure. */
  amount: PackageAmount,
  date: LocalDate.nullable(),
  /** C11: whether that date was worked out (`default`) or read from the package. */
  date_origin: DateOrigin,
  frozen: z.boolean(),
  /** Set when its date has passed today (D7a). */
  past_today: PastDate.nullable(),
  /** Set when its date has passed by the day asked about. */
  past: PastDate.nullable(),
});
export type Lot = z.infer<typeof Lot>;

export const StockOn = z.object({
  /** As `availableMany` gives them, packages past their date included. */
  foods: z.array(AvailableView),
  /** Every package that `foods` counts, each once, in the order cooking takes them today: those past their date last (D7, D7a). */
  lots: z.array(Lot),
});
export type StockOn = z.infer<typeof StockOn>;

/** What would be taken for one food. */
export const PlannedFood = z.discriminatedUnion("status", [
  /** B9a: never deducted. */
  NotStockedView,
  z.object({
    status: z.literal("stocked"),
    food_id: FoodId,
    /** The unit of `needed` and `short`: the food's own measure. A deduction is in its package's product's. */
    measure: Measure,
    needed: PackageAmount,
    /** D11: how much of the required part of `needed` stock doesn't cover; 0 if it covers it all. */
    short: PackageAmount,
    /**
     * The packages to take from, in draw order (D7), each as it is now, those past their date last (D7a). `past` is set on
     * those: they are taken only for what the others don't cover. `optional` is true when only an optional line needs it.
     */
    deductions: z.array(z.object({ package: PackageRecord, amount: PackageAmount, past: PastDate.nullable(), optional: z.boolean() })),
  }),
]);
export type PlannedFood = z.infer<typeof PlannedFood>;

/** A dry run of a cook's deductions, one entry per food in the order first asked for. */
export const DeductionPlan = z.object({ foods: z.array(PlannedFood) });
export type DeductionPlan = z.infer<typeof DeductionPlan>;

/**
 * F8: takes the amounts as the person left them, one entry per package; an amount of 0 takes nothing.
 * `expected_updated_at` is the package's in the plan. `shortfalls` are the plan's foods that stock didn't cover.
 */
export const ApplyDeductionsInput = z.object({
  cook_id: CookId,
  deductions: z
    .array(z.object({ package_id: PackageId, amount: z.number(), expected_updated_at: Timestamp }))
    .max(MAX_DEDUCTIONS)
    .refine((rows) => new Set(rows.map((row) => row.package_id)).size === rows.length, "duplicate_ids"),
  shortfalls: z
    .array(z.object({ food_id: FoodId, amount: z.number() }))
    .max(MAX_DEDUCTIONS)
    .refine((rows) => new Set(rows.map((row) => row.food_id)).size === rows.length, "duplicate_ids")
    .default([]),
  /** D7a: the packages past their date that the person said to use. One taken from without being here is refused. */
  past_date_ok: z.array(PackageId).max(MAX_DEDUCTIONS).default([]),
});
export type ApplyDeductionsInput = z.input<typeof ApplyDeductionsInput>;

export const CookInput = z.object({ cook_id: CookId });
export type CookInput = z.input<typeof CookInput>;
