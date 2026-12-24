// The recipes tables for SQLite (docs/features/e-recipes-and-nutrition/erd.md), declared once with Drizzle: the
// queries' types and the migrations (`drizzle/`, made by drizzle-kit from this file) both come from it. A row
// that refers to another of this module is tied to it with a foreign key; across modules there are none (rule 6.2).
// Amounts are whole thousandths in integers, timestamps are UTC text that sorts, booleans 0 and 1.
import { foreignKey, index, integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export const recipesRecipe = sqliteTable(
  "recipes_recipe",
  {
    id: text("id").notNull(),
    output_food_id: text("output_food_id").notNull(),
    name: text("name").notNull(),
    no_cooking: integer("no_cooking", { mode: "boolean" }).notNull(),
    finished_weight_g: integer("finished_weight_g", { mode: "number" }),
    finished_weight_set_at: text("finished_weight_set_at"),
    archived_at: text("archived_at"),
    created_at: text("created_at").notNull(),
    updated_at: text("updated_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.id] }), uniqueIndex("recipes_recipe_by_output").on(table.output_food_id)],
);

export const recipesStep = sqliteTable(
  "recipes_step",
  {
    id: text("id").notNull(),
    recipe_id: text("recipe_id").notNull(),
    position: integer("position", { mode: "number" }).notNull(),
    text: text("text").notNull(),
    created_at: text("created_at").notNull(),
    updated_at: text("updated_at").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.id] }),
    foreignKey({ columns: [table.recipe_id], foreignColumns: [recipesRecipe.id] }),
    index("recipes_step_by_recipe").on(table.recipe_id),
  ],
);

export const recipesIngredient = sqliteTable(
  "recipes_ingredient",
  {
    id: text("id").notNull(),
    recipe_id: text("recipe_id").notNull(),
    step_id: text("step_id").notNull(),
    position: integer("position", { mode: "number" }).notNull(),
    food_id: text("food_id").notNull(),
    amount: integer("amount", { mode: "number" }).notNull(),
    optional: integer("optional", { mode: "boolean" }).notNull(),
    note: text("note"),
    created_at: text("created_at").notNull(),
    updated_at: text("updated_at").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.id] }),
    foreignKey({ columns: [table.recipe_id], foreignColumns: [recipesRecipe.id] }),
    foreignKey({ columns: [table.step_id], foreignColumns: [recipesStep.id] }),
    index("recipes_ingredient_by_recipe").on(table.recipe_id),
  ],
);

export const recipesCook = sqliteTable(
  "recipes_cook",
  {
    id: text("id").notNull(),
    recipe_id: text("recipe_id").notNull(),
    cooked_at: text("cooked_at").notNull(),
    person_id: text("person_id"),
    batch_g: integer("batch_g", { mode: "number" }).notNull(),
    undone_at: text("undone_at"),
    created_at: text("created_at").notNull(),
    updated_at: text("updated_at").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.id] }),
    foreignKey({ columns: [table.recipe_id], foreignColumns: [recipesRecipe.id] }),
    index("recipes_cook_by_recipe").on(table.recipe_id),
  ],
);

/** The module's events (ERD section 12): saved in the transaction of the change, kept 30 days. */
export const recipesEvent = sqliteTable(
  "recipes_event",
  {
    id: text("id").primaryKey(),
    type: text("type").notNull(),
    subject: text("subject").notNull(),
    data: text("data").notNull(),
    occurred_at: text("occurred_at").notNull(),
  },
  (table) => [index("recipes_event_by_time").on(table.occurred_at)],
);
