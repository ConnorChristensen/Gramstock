// The ai tables for SQLite (docs/features/k-ai-helpers/erd.md). `drizzle/` is made from this file by drizzle-kit.
import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const aiHouseholdSettings = sqliteTable("ai_household_settings", {
  /** Always 1. */
  id: integer("id", { mode: "number" }).primaryKey(),
  enabled: integer("enabled", { mode: "boolean" }).notNull(),
  created_at: text("created_at").notNull(),
  updated_at: text("updated_at").notNull(),
});

export const aiEvent = sqliteTable(
  "ai_event",
  {
    id: text("id").primaryKey(),
    type: text("type").notNull(),
    subject: text("subject").notNull(),
    data: text("data").notNull(),
    occurred_at: text("occurred_at").notNull(),
  },
  (table) => [index("ai_event_by_time").on(table.occurred_at)],
);
