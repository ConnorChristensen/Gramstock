// The host's own tables (docs/features/j-onboarding-and-hosting/erd.md), declared once with Drizzle; the
// migration in `drizzle/` is made from it by drizzle-kit. The signing keys come with the signed tokens that
// need them.
import { integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

/** host_module: which modules are installed, at which contract version and schema version. */
export const hostModule = sqliteTable("host_module", {
  module: text("module").primaryKey(),
  contract_version: text("contract_version").notNull(),
  schema_version: integer("schema_version", { mode: "number" }).notNull(),
  base_url: text("base_url"),
  installed_at: text("installed_at").notNull(),
});

/** host_scanner_key: the key in the household's scanner address (D17). One row at most. */
export const hostScannerKey = sqliteTable("host_scanner_key", {
  id: text("id").primaryKey(),
  key_hash: text("key_hash").notNull(),
  created_at: text("created_at").notNull(),
});

/** host_workflow_run: one run of a workflow over several modules (ERD section 12). */
export const hostWorkflowRun = sqliteTable(
  "host_workflow_run",
  {
    id: text("id").primaryKey(),
    kind: text("kind", { enum: ["cook", "undo_cook", "eat", "undo_eat", "add_bowl", "remove_bowl", "log_meal", "day_end_snapshot", "correct_day"] }).notNull(),
    /** What the run is about: the cook, what a meal is eaten as, the meal from a template, or the day that ended or is corrected. */
    subject_id: text("subject_id").notNull(),
    /** What was asked and by whom: all a retry after a restart has to go on. */
    input: text("input", { mode: "json" }).$type<unknown>().notNull(),
    steps_done: text("steps_done", { mode: "json" }).$type<string[]>().notNull(),
    status: text("status", { enum: ["running", "done"] }).notNull(),
    attempts: integer("attempts", { mode: "number" }).notNull(),
    last_error: text("last_error"),
    next_attempt_at: text("next_attempt_at"),
    created_at: text("created_at").notNull(),
    updated_at: text("updated_at").notNull(),
  },
  (table) => [uniqueIndex("host_workflow_run_subject").on(table.kind, table.subject_id)],
);
