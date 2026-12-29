// The nutrition tables for SQLite (docs/features/b-foods/erd.md and i-nutrition-targets/erd.md), declared once with
// Drizzle: the queries' types and the migrations (`drizzle/`, made by drizzle-kit from this file) both come from it.
// Values per 100 are whole thousandths in integers; dates and timestamps are text that sorts.
import { sql } from "drizzle-orm";
import { index, integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export const nutritionFood = sqliteTable("nutrition_food", {
  /** A food of the catalog: no foreign key across modules (ERD section 6). */
  food_id: text("food_id").primaryKey(),
  created_at: text("created_at").notNull(),
  updated_at: text("updated_at").notNull(),
});

export const nutritionFoodValue = sqliteTable(
  "nutrition_food_value",
  {
    food_id: text("food_id")
      .notNull()
      .references(() => nutritionFood.food_id),
    nutrient_code: text("nutrient_code").notNull(),
    per_100: integer("per_100", { mode: "number" }).notNull(),
    source: text("source", { enum: ["open_food_facts", "usda_fdc", "label", "manual"] }).notNull(),
    is_estimate: integer("is_estimate", { mode: "boolean" }).notNull(),
    created_at: text("created_at").notNull(),
    updated_at: text("updated_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.food_id, table.nutrient_code] })],
);

/** What a cooked batch's values rest on; the lists are JSON. */
export const nutritionCook = sqliteTable("nutrition_cook", {
  /** A cook of recipes: no foreign key across modules. */
  cook_id: text("cook_id").primaryKey(),
  weight_estimated: integer("weight_estimated", { mode: "boolean" }).notNull(),
  generic: text("generic").notNull(),
  spreads: text("spreads").notNull(),
  assumed_density: text("assumed_density").notNull(),
  excluded_to_taste: text("excluded_to_taste").notNull(),
  missing: text("missing").notNull(),
  group_missing: text("group_missing").notNull().default("[]"),
  guessed: text("guessed").notNull().default("[]"),
  created_at: text("created_at").notNull(),
  updated_at: text("updated_at").notNull(),
});

/** Per 100 g of the finished dish, in whole thousandths. */
export const nutritionCookValue = sqliteTable(
  "nutrition_cook_value",
  {
    cook_id: text("cook_id")
      .notNull()
      .references(() => nutritionCook.cook_id),
    nutrient_code: text("nutrient_code").notNull(),
    min: integer("min", { mode: "number" }).notNull(),
    avg: integer("avg", { mode: "number" }).notNull(),
    max: integer("max", { mode: "number" }).notNull(),
    partial: integer("partial", { mode: "boolean" }).notNull(),
    created_at: text("created_at").notNull(),
    updated_at: text("updated_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.cook_id, table.nutrient_code] })],
);

/** A batch's grams of each food group per 100 g, in whole thousandths. */
export const nutritionCookGroup = sqliteTable(
  "nutrition_cook_group",
  {
    cook_id: text("cook_id")
      .notNull()
      .references(() => nutritionCook.cook_id),
    food_group_id: text("food_group_id").notNull(),
    min: integer("min", { mode: "number" }).notNull(),
    avg: integer("avg", { mode: "number" }).notNull(),
    max: integer("max", { mode: "number" }).notNull(),
    partial: integer("partial", { mode: "boolean" }).notNull().default(false),
    created_at: text("created_at").notNull(),
    updated_at: text("updated_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.cook_id, table.food_group_id] })],
);

export const nutritionPersonSettings = sqliteTable("nutrition_person_settings", {
  person_id: text("person_id").primaryKey(),
  tracking: integer("tracking", { mode: "boolean" }).notNull(),
  tracking_since: text("tracking_since"),
  energy_unit: text("energy_unit", { enum: ["kcal", "kJ"] }),
  on_target_percent: integer("on_target_percent", { mode: "number" }).notNull().default(10),
  close_percent: integer("close_percent", { mode: "number" }).notNull().default(20),
  created_at: text("created_at").notNull(),
  updated_at: text("updated_at").notNull(),
});

/**
 * Amounts per day are whole thousandths; a null amount is none from that day. A row is about a nutrient or a food group,
 * so it has two unique indexes, one for each.
 */
export const nutritionTarget = sqliteTable(
  "nutrition_target",
  {
    id: text("id").primaryKey(),
    person_id: text("person_id").notNull(),
    nutrient_code: text("nutrient_code"),
    food_group_code: text("food_group_code", { enum: ["fruit_veg"] }),
    kind: text("kind", { enum: ["target", "min", "max"] }).notNull(),
    amount: integer("amount", { mode: "number" }),
    unit: text("unit", { enum: ["absolute", "percent_energy"] }).notNull().default("absolute"),
    origin: text("origin", { enum: ["guideline", "manual"] }).notNull().default("manual"),
    valid_from: text("valid_from").notNull(),
    created_at: text("created_at").notNull(),
    updated_at: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("nutrition_target_by_nutrient").on(table.person_id, table.nutrient_code, table.kind, table.valid_from).where(sql`${table.nutrient_code} IS NOT NULL`),
    uniqueIndex("nutrition_target_by_food_group").on(table.person_id, table.food_group_code, table.kind, table.valid_from).where(sql`${table.food_group_code} IS NOT NULL`),
  ],
);

/** What the household answered about a food's group. */
export const nutritionFoodGroupTag = sqliteTable(
  "nutrition_food_group_tag",
  {
    /** A food of the catalog: no foreign key across modules. */
    food_id: text("food_id").notNull(),
    food_group_code: text("food_group_code", { enum: ["fruit_veg"] }).notNull(),
    in_group: integer("in_group", { mode: "boolean" }).notNull(),
    created_at: text("created_at").notNull(),
    updated_at: text("updated_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.food_id, table.food_group_code] })],
);

/** The module's events (ERD section 12): saved in the transaction of the change, kept 30 days. */
export const nutritionEvent = sqliteTable(
  "nutrition_event",
  {
    id: text("id").primaryKey(),
    type: text("type").notNull(),
    subject: text("subject").notNull(),
    data: text("data").notNull(),
    occurred_at: text("occurred_at").notNull(),
  },
  (table) => [index("nutrition_event_by_time").on(table.occurred_at)],
);
