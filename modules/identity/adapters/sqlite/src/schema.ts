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
    /** Null for someone without a login. */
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

export const identityUser = sqliteTable("identity_user", {
  id: text("id").primaryKey(),
  locale: text("locale").notNull(),
  created_at: text("created_at").notNull(),
  updated_at: text("updated_at").notNull(),
});

export const identityCredential = sqliteTable(
  "identity_credential",
  {
    id: text("id").primaryKey(),
    user_id: text("user_id")
      .notNull()
      .references(() => identityUser.id),
    password_hash: text("password_hash").notNull(),
    created_at: text("created_at").notNull(),
    updated_at: text("updated_at").notNull(),
  },
  (table) => [uniqueIndex("identity_credential_by_user").on(table.user_id)],
);

export const identitySession = sqliteTable(
  "identity_session",
  {
    id: text("id").primaryKey(),
    user_id: text("user_id")
      .notNull()
      .references(() => identityUser.id),
    token_hash: text("token_hash").notNull(),
    last_used_at: text("last_used_at").notNull(),
    expires_at: text("expires_at").notNull(),
    created_at: text("created_at").notNull(),
    updated_at: text("updated_at").notNull(),
  },
  (table) => [uniqueIndex("identity_session_by_token").on(table.token_hash), index("identity_session_by_user").on(table.user_id)],
);

export const identityInvite = sqliteTable(
  "identity_invite",
  {
    id: text("id").primaryKey(),
    invited_by: text("invited_by").references(() => identityPerson.id),
    purpose: text("purpose", { enum: ["join", "new_password"] }).notNull(),
    token_hash: text("token_hash").notNull(),
    for_person_id: text("for_person_id").references(() => identityPerson.id),
    expires_at: text("expires_at").notNull(),
    accepted_at: text("accepted_at"),
    withdrawn_at: text("withdrawn_at"),
    created_at: text("created_at").notNull(),
    updated_at: text("updated_at").notNull(),
  },
  (table) => [uniqueIndex("identity_invite_by_token").on(table.token_hash)],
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
