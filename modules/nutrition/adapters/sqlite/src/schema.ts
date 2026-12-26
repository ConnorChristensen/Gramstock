// The nutrition tables for SQLite (docs/features/b-foods/erd.md and i-nutrition-targets/erd.md), declared once with
// Drizzle: the queries' types and the migrations (`drizzle/`, made by drizzle-kit from this file) both come from it.
// Values per 100 are whole thousandths in integers; dates and timestamps are text that sorts.
import { index, integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";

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

export const nutritionPersonSettings = sqliteTable("nutrition_person_settings", {
  person_id: text("person_id").primaryKey(),
  tracking: integer("tracking", { mode: "boolean" }).notNull(),
  tracking_since: text("tracking_since"),
  energy_unit: text("energy_unit", { enum: ["kcal", "kJ"] }),
  created_at: text("created_at").notNull(),
  updated_at: text("updated_at").notNull(),
});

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
