// The host's own tables (docs/features/j-onboarding-and-hosting/erd.md), declared once with Drizzle; the
// migration in `drizzle/` is made from it by drizzle-kit. Only the module registry exists so far: the
// workflow runs and signing keys come with the workflows and the signed tokens that need them.
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

/** host_module: which modules are installed, at which contract version and schema version. */
export const hostModule = sqliteTable("host_module", {
  module: text("module").primaryKey(),
  contract_version: text("contract_version").notNull(),
  schema_version: integer("schema_version", { mode: "number" }).notNull(),
  base_url: text("base_url"),
  installed_at: text("installed_at").notNull(),
});
