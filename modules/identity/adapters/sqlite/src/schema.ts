// The identity tables for SQLite (docs/features/a-accounts-and-households/erd.md), declared once with Drizzle: the
// queries' types and the migrations (`drizzle/`, made by drizzle-kit from this file) both come from it. There is
// one household per instance (A6), so a person has no column for it. Timestamps are UTC text that sorts.
import { index, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export const identityHousehold = sqliteTable("identity_household", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  time_zone: text("time_zone").notNull(),
  locale: text("locale").notNull(),
  country: text("country").notNull(),
  created_at: text("created_at").notNull(),
  updated_at: text("updated_at").notNull(),
});

export const identityPerson = sqliteTable(
  "identity_person",
  {
    id: text("id").primaryKey(),
    /** Null until the person has a login; users come with sign-in. */
    user_id: text("user_id"),
    display_name: text("display_name").notNull(),
    colour: text("colour", { enum: ["blue", "green", "yellow", "orange", "pink", "violet"] }).notNull(),
    role: text("role", { enum: ["owner", "member"] }).notNull(),
    archived_at: text("archived_at"),
    created_at: text("created_at").notNull(),
    updated_at: text("updated_at").notNull(),
  },
  // SQLite lets any number of rows have no user.
  (table) => [uniqueIndex("identity_person_by_user").on(table.user_id)],
);

/** The module's events (ERD section 12): saved in the transaction of the change, kept 30 days. */
export const identityEvent = sqliteTable(
  "identity_event",
  {
    id: text("id").primaryKey(),
    type: text("type").notNull(),
    subject: text("subject").notNull(),
    data: text("data").notNull(),
    occurred_at: text("occurred_at").notNull(),
  },
  (table) => [index("identity_event_by_time").on(table.occurred_at)],
);
