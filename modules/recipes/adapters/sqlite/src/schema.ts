// The recipes tables for SQLite (docs/features/e-recipes-and-nutrition/erd.md), declared once with Drizzle: the
// queries' types and the migrations (`drizzle/`, made by drizzle-kit from this file) both come from it. A row
// that refers to another of this module is tied to it with a foreign key; across modules there are none (rule 6.2).
// Amounts are whole thousandths in integers (a template's are whole g or ml, and an original measure is a plain number), timestamps are UTC text that sorts, booleans 0 and 1.
import { foreignKey, index, integer, primaryKey, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export const recipesRecipe = sqliteTable(
  "recipes_recipe",
  {
    id: text("id").notNull(),
    output_food_id: text("output_food_id").notNull(),
    /** F14. The template is archived, never deleted, so the row it names stays. */
    from_template_id: text("from_template_id").references(() => recipesTemplate.id),
    /** F15. */
    of_meal: integer("of_meal", { mode: "boolean" }).notNull().default(false),
    name: text("name").notNull(),
    type: text("type", { enum: ["main", "side", "snack", "ingredient"] }),
    no_cooking: integer("no_cooking", { mode: "boolean" }).notNull(),
    finished_weight_g: integer("finished_weight_g", { mode: "number" }),
    finished_weight_set_at: text("finished_weight_set_at"),
    original_ingredients: text("original_ingredients"),
    original_steps: text("original_steps"),
    unconverted: integer("unconverted", { mode: "boolean" }).notNull().default(false),
    original_text: text("original_text"),
    original_url: text("original_url"),
    unverified: integer("unverified", { mode: "boolean" }).notNull().default(false),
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
    original_text: text("original_text"),
    /** E1: read and replaced whole with its step, so never queried on its own. */
    timers: text("timers", { mode: "json" }).notNull().default([]),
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
    food_id: text("food_id"),
    amount: integer("amount", { mode: "number" }),
    optional: integer("optional", { mode: "boolean" }).notNull(),
    note: text("note"),
    original_text: text("original_text"),
    original_amount: real("original_amount"),
    original_unit: text("original_unit", { enum: ["cup", "tsp", "tbsp", "oz", "piece", "g", "ml"] }),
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

export const recipesTemplate = sqliteTable(
  "recipes_template",
  {
    id: text("id").notNull(),
    name: text("name").notNull(),
    type: text("type", { enum: ["main", "side", "snack", "ingredient"] }),
    archived_at: text("archived_at"),
    created_at: text("created_at").notNull(),
    updated_at: text("updated_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.id] })],
);

export const recipesTemplatePart = sqliteTable(
  "recipes_template_part",
  {
    id: text("id").notNull(),
    template_id: text("template_id").notNull(),
    position: integer("position", { mode: "number" }).notNull(),
    name: text("name"),
    min_count: integer("min_count", { mode: "number" }).notNull().default(1),
    /** Null: no maximum. */
    max_count: integer("max_foods", { mode: "number" }),
    instructions: text("instructions"),
    created_at: text("created_at").notNull(),
    updated_at: text("updated_at").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.id] }),
    foreignKey({ columns: [table.template_id], foreignColumns: [recipesTemplate.id] }),
    index("recipes_template_part_by_template").on(table.template_id),
  ],
);

export const recipesTemplateRow = sqliteTable(
  "recipes_template_row",
  {
    part_id: text("part_id").notNull(),
    food_id: text("food_id").notNull(),
    position: integer("position", { mode: "number" }).notNull(),
    amount_each: integer("amount_each", { mode: "number" }).notNull(),
    created_at: text("created_at").notNull(),
    updated_at: text("updated_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.part_id, table.food_id] }), foreignKey({ columns: [table.part_id], foreignColumns: [recipesTemplatePart.id] })],
);

export const recipesTemplateChoice = sqliteTable(
  "recipes_template_choice",
  {
    part_id: text("part_id").notNull(),
    food_id: text("food_id").notNull(),
    row_food_id: text("row_food_id").notNull(),
    created_at: text("created_at").notNull(),
    updated_at: text("updated_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.part_id, table.food_id] }), foreignKey({ columns: [table.part_id, table.row_food_id], foreignColumns: [recipesTemplateRow.part_id, recipesTemplateRow.food_id] })],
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
