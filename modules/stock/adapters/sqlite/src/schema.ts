// Stock's tables for SQLite (docs/features/c-expiry-defaults/erd.md and d-stock/erd.md), declared once with
// Drizzle: the queries' types and the migrations (`drizzle/`, made by drizzle-kit from this file) both come
// from it, so they can't drift apart. A row that refers to another of this module is tied to it with a
// foreign key; a food, product or person of another module is a plain ID with none (rule 6.2).
// Amounts are whole thousandths in integers, dates `YYYY-MM-DD` text, timestamps UTC text that sorts,
// booleans 0 and 1.
import { sql } from "drizzle-orm";
import { check, foreignKey, index, integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export const stockPackage = sqliteTable(
  "stock_package",
  {
    id: text("id").notNull(),
    product_id: text("product_id").notNull(),
    size: integer("size", { mode: "number" }).notNull(),
    remaining: integer("remaining", { mode: "number" }).notNull(),
    opened_at: text("opened_at"),
    frozen: integer("frozen", { mode: "boolean" }).notNull(),
    frozen_at: text("frozen_at"),
    thawed_at: text("thawed_at"),
    date: text("date"),
    date_origin: text("date_origin", { enum: ["default", "printed"] }).notNull(),
    added_via: text("added_via", { enum: ["scan", "manual", "shopping", "cook"] }).notNull(),
    cook_id: text("cook_id"),
    removed_at: text("removed_at"),
    removed_as: text("removed_as", { enum: ["used_up", "binned"] }),
    created_at: text("created_at").notNull(),
    updated_at: text("updated_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.id] }), index("stock_package_by_product").on(table.product_id), index("stock_package_by_cook").on(table.cook_id)],
);

export const stockMovement = sqliteTable(
  "stock_movement",
  {
    id: text("id").notNull(),
    package_id: text("package_id").notNull(),
    kind: text("kind", { enum: ["add", "deduct", "open", "freeze", "thaw", "set_amount", "set_size", "set_date", "remove", "undo"] }).notNull(),
    reverses_id: text("reverses_id"),
    amount: integer("amount", { mode: "number" }),
    cook_id: text("cook_id"),
    person_id: text("person_id"),
    occurred_at: text("occurred_at").notNull(),
    previous_date: text("previous_date"),
    previous_date_origin: text("previous_date_origin", { enum: ["default", "printed"] }),
    created_at: text("created_at").notNull(),
    updated_at: text("updated_at").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.id] }),
    foreignKey({ columns: [table.package_id], foreignColumns: [stockPackage.id] }),
    foreignKey({ columns: [table.reverses_id], foreignColumns: [table.id] }),
    index("stock_movement_by_package").on(table.package_id),
    index("stock_movement_by_time").on(table.occurred_at),
    index("stock_movement_by_cook").on(table.cook_id),
  ],
);

/** D11: what cooking needed and stock didn't have. */
export const stockShortfall = sqliteTable(
  "stock_shortfall",
  {
    id: text("id").notNull(),
    food_id: text("food_id").notNull(),
    amount: integer("amount", { mode: "number" }).notNull(),
    cook_id: text("cook_id"),
    occurred_at: text("occurred_at").notNull(),
    resolved_at: text("resolved_at"),
    created_at: text("created_at").notNull(),
    updated_at: text("updated_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.id] }), index("stock_shortfall_by_food").on(table.food_id), index("stock_shortfall_by_cook").on(table.cook_id)],
);

/** D16: unknown barcodes scanned in, kept for an hour. */
export const stockUnknownScan = sqliteTable(
  "stock_unknown_scan",
  {
    id: text("id").notNull(),
    barcode: text("barcode").notNull(),
    person_id: text("person_id"),
    occurred_at: text("occurred_at").notNull(),
    created_at: text("created_at").notNull(),
    updated_at: text("updated_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.id] })],
);

const UNITS = ["day", "month", "year"] as const;

/** A named shelf life, or one product's own values (C2). */
export const stockShelfLife = sqliteTable(
  "stock_shelf_life",
  {
    id: text("id").notNull(),
    name: text("name"),
    only_for: text("only_for"),
    date_type: text("date_type", { enum: ["best_before", "use_by", "none"] }).notNull(),
    sealed_days: integer("sealed_days", { mode: "number" }),
    opened_days: integer("opened_days", { mode: "number" }),
    frozen_days: integer("frozen_days", { mode: "number" }),
    thawed_days: integer("thawed_days", { mode: "number" }),
    sealed_unit: text("sealed_unit", { enum: UNITS }),
    opened_unit: text("opened_unit", { enum: UNITS }),
    frozen_unit: text("frozen_unit", { enum: UNITS }),
    thawed_unit: text("thawed_unit", { enum: UNITS }),
    usually_frozen: integer("usually_frozen", { mode: "boolean" }).notNull(),
    created_at: text("created_at").notNull(),
    updated_at: text("updated_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.id] }), uniqueIndex("stock_shelf_life_only_for").on(table.only_for)],
);

/** What one product picked (C2): a shelf life, or what the date it is asked for each time means. */
export const stockFoodShelfLife = sqliteTable(
  "stock_food_shelf_life",
  {
    food_id: text("food_id").notNull(),
    shelf_life_id: text("shelf_life_id"),
    date_type: text("date_type", { enum: ["best_before", "use_by"] }),
    created_at: text("created_at").notNull(),
    updated_at: text("updated_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.food_id] }), foreignKey({ columns: [table.shelf_life_id], foreignColumns: [stockShelfLife.id] })],
);

/** The instance's household has one row, with `id` 1. */
export const stockHouseholdSettings = sqliteTable(
  "stock_household_settings",
  {
    id: integer("id", { mode: "number" }).primaryKey(),
    reminder_time: text("reminder_time"),
    printed_date_order: text("printed_date_order", { enum: ["dmy", "mdy"] }).notNull().default("dmy"),
    expiring_soon_days: integer("expiring_soon_days", { mode: "number" }).notNull().default(7),
    leftovers_shelf_life_id: text("leftovers_shelf_life_id"),
    created_at: text("created_at").notNull(),
    updated_at: text("updated_at").notNull(),
  },
  (table) => [check("stock_household_settings_one_row", sql`${table.id} = 1`)],
);

/** B9: a category's minimum, in thousandths of its measure. */
export const stockKeepStocked = sqliteTable(
  "stock_keep_stocked",
  {
    id: text("id").primaryKey(),
    food_id: text("food_id").notNull(),
    min_amount: integer("min_amount", { mode: "number" }).notNull(),
    created_at: text("created_at").notNull(),
    updated_at: text("updated_at").notNull(),
  },
  (table) => [uniqueIndex("stock_keep_stocked_by_food").on(table.food_id)],
);

export const stockUntrackedFood = sqliteTable(
  "stock_untracked_food",
  {
    food_id: text("food_id").notNull(),
    created_at: text("created_at").notNull(),
    updated_at: text("updated_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.food_id] })],
);

/** The module's events (ERD section 12): saved in the transaction of the change, kept 30 days. */
export const stockEvent = sqliteTable(
  "stock_event",
  {
    id: text("id").primaryKey(),
    type: text("type").notNull(),
    subject: text("subject").notNull(),
    data: text("data").notNull(),
    occurred_at: text("occurred_at").notNull(),
  },
  (table) => [index("stock_event_by_time").on(table.occurred_at)],
);

/** How far stock has got in another module's events (ERD section 12, rule 2). */
export const stockSubscription = sqliteTable("stock_subscription", {
  source_module: text("source_module").primaryKey(),
  last_event_id: text("last_event_id").notNull(),
});
