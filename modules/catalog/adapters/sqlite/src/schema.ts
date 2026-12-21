// The catalog's tables for SQLite (docs/features/b-foods/erd.md), declared once with Drizzle: the queries'
// types and the migrations (`drizzle/`, made by drizzle-kit from this file) both come from it, so they
// can't drift apart. Rows of a household are told apart by `household_id` in every key (ERD rule 6.4),
// and a row that refers to another of this module is tied to it with a foreign key; across modules
// there are none (rule 6.2).
// Amounts are whole thousandths in integers, timestamps are UTC text that sorts, booleans 0 and 1.
import { foreignKey, index, integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const catalogFood = sqliteTable(
  "catalog_food",
  {
    household_id: text("household_id").notNull(),
    id: text("id").notNull(),
    kind: text("kind", { enum: ["product", "category"] }).notNull(),
    name: text("name").notNull(),
    measure: text("measure", { enum: ["g", "ml"] }).notNull(),
    archived_at: text("archived_at"),
    created_at: text("created_at").notNull(),
    updated_at: text("updated_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.household_id, table.id] })],
);

export const catalogProduct = sqliteTable(
  "catalog_product",
  {
    household_id: text("household_id").notNull(),
    food_id: text("food_id").notNull(),
    brand: text("brand"),
    package_size: integer("package_size", { mode: "number" }),
    loose: integer("loose", { mode: "boolean" }).notNull(),
    created_at: text("created_at").notNull(),
    updated_at: text("updated_at").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.household_id, table.food_id] }),
    foreignKey({ columns: [table.household_id, table.food_id], foreignColumns: [catalogFood.household_id, catalogFood.id] }),
  ],
);

export const catalogMembership = sqliteTable(
  "catalog_membership",
  {
    household_id: text("household_id").notNull(),
    category_id: text("category_id").notNull(),
    member_id: text("member_id").notNull(),
    created_at: text("created_at").notNull(),
    updated_at: text("updated_at").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.household_id, table.category_id, table.member_id] }),
    foreignKey({ columns: [table.household_id, table.category_id], foreignColumns: [catalogFood.household_id, catalogFood.id] }),
    foreignKey({ columns: [table.household_id, table.member_id], foreignColumns: [catalogFood.household_id, catalogFood.id] }),
    index("catalog_membership_by_member").on(table.household_id, table.member_id),
  ],
);

export const catalogBarcode = sqliteTable(
  "catalog_barcode",
  {
    household_id: text("household_id").notNull(),
    barcode: text("barcode").notNull(),
    product_id: text("product_id").notNull(),
    packages_per_scan: integer("packages_per_scan", { mode: "number" }).notNull(),
    created_at: text("created_at").notNull(),
    updated_at: text("updated_at").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.household_id, table.barcode] }),
    foreignKey({ columns: [table.household_id, table.product_id], foreignColumns: [catalogProduct.household_id, catalogProduct.food_id] }),
    index("catalog_barcode_by_product").on(table.household_id, table.product_id),
  ],
);

export const catalogInheritanceChoice = sqliteTable(
  "catalog_inheritance_choice",
  {
    household_id: text("household_id").notNull(),
    food_id: text("food_id").notNull(),
    setting_key: text("setting_key").notNull(),
    winning_category_id: text("winning_category_id").notNull(),
    created_at: text("created_at").notNull(),
    updated_at: text("updated_at").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.household_id, table.food_id, table.setting_key] }),
    foreignKey({ columns: [table.household_id, table.food_id], foreignColumns: [catalogFood.household_id, catalogFood.id] }),
    foreignKey({ columns: [table.household_id, table.winning_category_id], foreignColumns: [catalogFood.household_id, catalogFood.id] }),
  ],
);

/** The module's events (ERD section 12): saved in the transaction of the change, kept 30 days. `household_id` is null for instance-wide events. */
export const catalogEvent = sqliteTable(
  "catalog_event",
  {
    id: text("id").primaryKey(),
    household_id: text("household_id"),
    type: text("type").notNull(),
    subject: text("subject").notNull(),
    data: text("data").notNull(),
    occurred_at: text("occurred_at").notNull(),
  },
  (table) => [index("catalog_event_by_household").on(table.household_id, table.id), index("catalog_event_by_time").on(table.occurred_at)],
);
