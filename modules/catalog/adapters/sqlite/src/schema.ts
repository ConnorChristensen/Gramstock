// The catalog's tables for SQLite (docs/features/b-foods/erd.md), declared once with Drizzle: the queries'
// types and the migrations (`drizzle/`, made by drizzle-kit from this file) both come from it, so they
// can't drift apart. A row that refers to another of this module is tied to it with a foreign key;
// across modules there are none (rule 6.2).
// Amounts are whole thousandths in integers, timestamps are UTC text that sorts, booleans 0 and 1.
import { foreignKey, index, integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export const catalogFood = sqliteTable(
  "catalog_food",
  {
    id: text("id").notNull(),
    kind: text("kind", { enum: ["product", "category"] }).notNull(),
    name: text("name").notNull(),
    measure: text("measure", { enum: ["g", "ml"] }).notNull(),
    density_g_per_ml: integer("density_g_per_ml", { mode: "number" }),
    density_source: text("density_source", { enum: ["usda_fdc", "fao_infoods", "manual"] }),
    special: text("special", { enum: ["fruit", "vegetable"] }),
    archived_at: text("archived_at"),
    created_at: text("created_at").notNull(),
    updated_at: text("updated_at").notNull(),
  },
  // B20: one of each. SQLite counts no two nulls as the same, so this only holds the special ones.
  (table) => [primaryKey({ columns: [table.id] }), uniqueIndex("catalog_food_special").on(table.special)],
);

export const catalogProduct = sqliteTable(
  "catalog_product",
  {
    food_id: text("food_id").notNull(),
    brand: text("brand"),
    package_size: integer("package_size", { mode: "number" }),
    loose: integer("loose", { mode: "boolean" }).notNull(),
    prepared: integer("prepared", { mode: "boolean" }).notNull().default(false),
    listed: integer("listed", { mode: "boolean" }).notNull().default(true),
    created_at: text("created_at").notNull(),
    updated_at: text("updated_at").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.food_id] }),
    foreignKey({ columns: [table.food_id], foreignColumns: [catalogFood.id] }),
  ],
);

export const catalogMembership = sqliteTable(
  "catalog_membership",
  {
    category_id: text("category_id").notNull(),
    member_id: text("member_id").notNull(),
    created_at: text("created_at").notNull(),
    updated_at: text("updated_at").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.category_id, table.member_id] }),
    foreignKey({ columns: [table.category_id], foreignColumns: [catalogFood.id] }),
    foreignKey({ columns: [table.member_id], foreignColumns: [catalogFood.id] }),
    index("catalog_membership_by_member").on(table.member_id),
  ],
);

export const catalogBarcode = sqliteTable(
  "catalog_barcode",
  {
    barcode: text("barcode").notNull(),
    product_id: text("product_id").notNull(),
    created_at: text("created_at").notNull(),
    updated_at: text("updated_at").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.barcode] }),
    foreignKey({ columns: [table.product_id], foreignColumns: [catalogProduct.food_id] }),
    index("catalog_barcode_by_product").on(table.product_id),
  ],
);

export const catalogExternalRef = sqliteTable(
  "catalog_external_ref",
  {
    id: text("id").notNull(),
    food_id: text("food_id").notNull(),
    source: text("source", { enum: ["open_food_facts", "usda_fdc"] }).notNull(),
    external_id: text("external_id").notNull(),
    name_language: text("name_language"),
    source_categories: text("source_categories", { mode: "json" }),
    fetched_at: text("fetched_at").notNull(),
    created_at: text("created_at").notNull(),
    updated_at: text("updated_at").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.food_id, table.source, table.external_id] }),
    foreignKey({ columns: [table.food_id], foreignColumns: [catalogFood.id] }),
  ],
);

export const catalogInheritanceChoice = sqliteTable(
  "catalog_inheritance_choice",
  {
    food_id: text("food_id").notNull(),
    setting_key: text("setting_key").notNull(),
    winning_category_id: text("winning_category_id").notNull(),
    created_at: text("created_at").notNull(),
    updated_at: text("updated_at").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.food_id, table.setting_key] }),
    foreignKey({ columns: [table.food_id], foreignColumns: [catalogFood.id] }),
    foreignKey({ columns: [table.winning_category_id], foreignColumns: [catalogFood.id] }),
  ],
);

export const catalogPersonSettings = sqliteTable(
  "catalog_person_settings",
  {
    person_id: text("person_id").notNull(),
    product_name_format: text("product_name_format").notNull(),
    created_at: text("created_at").notNull(),
    updated_at: text("updated_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.person_id] })],
);

/** The module's events (ERD section 12): saved in the transaction of the change, kept 30 days. */
export const catalogEvent = sqliteTable(
  "catalog_event",
  {
    id: text("id").primaryKey(),
    type: text("type").notNull(),
    subject: text("subject").notNull(),
    data: text("data").notNull(),
    occurred_at: text("occurred_at").notNull(),
  },
  (table) => [index("catalog_event_by_time").on(table.occurred_at)],
);
