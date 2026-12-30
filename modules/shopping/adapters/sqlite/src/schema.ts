// The shopping tables for SQLite (docs/features/g-shopping/erd.md), declared once with Drizzle: the queries' types
// and the migrations (`drizzle/`, made by drizzle-kit from this file) both come from it. Amounts are whole
// thousandths; timestamps are UTC text that sorts.
import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const shoppingEntry = sqliteTable("shopping_entry", {
  id: text("id").primaryKey(),
  food_id: text("food_id"),
  free_text: text("free_text"),
  amount: integer("amount", { mode: "number" }),
  packages: integer("packages", { mode: "number" }),
  origin: text("origin", { enum: ["manual", "plan", "keep_stocked"] }).notNull(),
  added_by: text("added_by"),
  checked_at: text("checked_at"),
  checked_by: text("checked_by"),
  put_away_at: text("put_away_at"),
  created_at: text("created_at").notNull(),
  updated_at: text("updated_at").notNull(),
});

/** The module's events (ERD section 12): saved in the transaction of the change, kept 30 days. */
export const shoppingEvent = sqliteTable(
  "shopping_event",
  {
    id: text("id").primaryKey(),
    type: text("type").notNull(),
    subject: text("subject").notNull(),
    data: text("data").notNull(),
    occurred_at: text("occurred_at").notNull(),
  },
  (table) => [index("shopping_event_by_time").on(table.occurred_at)],
);
