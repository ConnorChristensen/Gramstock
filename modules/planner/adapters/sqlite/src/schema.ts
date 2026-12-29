// The planner tables for SQLite (docs/features/f-week-planner/erd.md), declared once with Drizzle: the queries'
// types and the migrations (`drizzle/`, made by drizzle-kit from this file) both come from it. There is one
// household per instance (A6). Amounts are whole thousandths in integers; dates and timestamps are text that sorts.
import { foreignKey, index, integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const plannerHouseholdSettings = sqliteTable("planner_household_settings", {
  /** Always 1. */
  id: integer("id", { mode: "number" }).primaryKey(),
  week_start: text("week_start", { enum: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] }).notNull(),
  created_at: text("created_at").notNull(),
  updated_at: text("updated_at").notNull(),
});

export const plannerSlot = sqliteTable("planner_slot", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  position: integer("position", { mode: "number" }).notNull(),
  archived_at: text("archived_at"),
  created_at: text("created_at").notNull(),
  updated_at: text("updated_at").notNull(),
});

export const plannerPersonSettings = sqliteTable("planner_person_settings", {
  person_id: text("person_id").primaryKey(),
  default_portion_g: integer("default_portion_g", { mode: "number" }),
  created_at: text("created_at").notNull(),
  updated_at: text("updated_at").notNull(),
});

export const plannerEntry = sqliteTable(
  "planner_entry",
  {
    id: text("id").primaryKey(),
    date: text("date").notNull(),
    slot_id: text("slot_id")
      .notNull()
      .references(() => plannerSlot.id),
    position: integer("position", { mode: "number" }).notNull(),
    kind: text("kind", { enum: ["cook", "from_batch", "food"] }).notNull(),
    /** The dish eaten from. No foreign key: the two tables would depend on each other; the module keeps it true. */
    batch_dish_id: text("batch_dish_id"),
    food_id: text("food_id"),
    done_at: text("done_at"),
    eaten_id: text("eaten_id"),
    created_at: text("created_at").notNull(),
    updated_at: text("updated_at").notNull(),
  },
  (table) => [index("planner_entry_by_date").on(table.date), index("planner_entry_by_batch").on(table.batch_dish_id)],
);

export const plannerDish = sqliteTable(
  "planner_dish",
  {
    id: text("id").primaryKey(),
    entry_id: text("entry_id")
      .notNull()
      .references(() => plannerEntry.id, { onDelete: "cascade" }),
    recipe_id: text("recipe_id").notNull(),
    extra_g: integer("extra_g", { mode: "number" }).notNull(),
    cook_id: text("cook_id"),
    created_at: text("created_at").notNull(),
    updated_at: text("updated_at").notNull(),
  },
  (table) => [index("planner_dish_by_entry").on(table.entry_id), index("planner_dish_by_cook").on(table.cook_id)],
);

export const plannerPortion = sqliteTable(
  "planner_portion",
  {
    entry_id: text("entry_id").notNull(),
    person_id: text("person_id").notNull(),
    dish_id: text("dish_id"),
    grams: integer("grams", { mode: "number" }).notNull(),
    origin: text("origin", { enum: ["manual", "default", "auto"] }).notNull(),
    plate_weighed: integer("plate_weighed", { mode: "boolean" }).notNull().default(false),
    created_at: text("created_at").notNull(),
    updated_at: text("updated_at").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.entry_id, table.person_id] }),
    foreignKey({ columns: [table.entry_id], foreignColumns: [plannerEntry.id] }).onDelete("cascade"),
  ],
);

export const plannerSlotShare = sqliteTable(
  "planner_slot_share",
  {
    person_id: text("person_id").notNull(),
    slot_id: text("slot_id")
      .notNull()
      .references(() => plannerSlot.id),
    percent: integer("percent", { mode: "number" }).notNull(),
    created_at: text("created_at").notNull(),
    updated_at: text("updated_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.person_id, table.slot_id] })],
);

export const plannerSkip = sqliteTable(
  "planner_skip",
  {
    date: text("date").notNull(),
    slot_id: text("slot_id")
      .notNull()
      .references(() => plannerSlot.id),
    person_id: text("person_id").notNull(),
    created_at: text("created_at").notNull(),
    updated_at: text("updated_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.date, table.slot_id, table.person_id] })],
);

/** The module's events (ERD section 12): saved in the transaction of the change, kept 30 days. */
export const plannerEvent = sqliteTable(
  "planner_event",
  {
    id: text("id").primaryKey(),
    type: text("type").notNull(),
    subject: text("subject").notNull(),
    data: text("data").notNull(),
    occurred_at: text("occurred_at").notNull(),
  },
  (table) => [index("planner_event_by_time").on(table.occurred_at)],
);
