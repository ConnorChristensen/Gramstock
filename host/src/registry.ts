// The module registry (J ERD): which modules are installed at which versions, as the UI reads it to show
// only the features whose modules are there (J2).
import { z } from "zod";
import { Timestamp } from "@gramstock/shared/dates";
import { ModuleName } from "@gramstock/shared/request-context";
import type { HostDatabase } from "./database.ts";
import { hostModule } from "./schema.ts";

export const HostModuleRecord = z.object({
  module: ModuleName,
  contract_version: z.string().regex(/^\d+\.\d+\.\d+$/u),
  schema_version: z.int().min(0),
  base_url: z.string().nullable(),
  installed_at: Timestamp,
});
export type HostModuleRecord = z.infer<typeof HostModuleRecord>;

export function listModules(db: HostDatabase): HostModuleRecord[] {
  return db
    .select()
    .from(hostModule)
    .all()
    .map((row) => HostModuleRecord.parse(row))
    .sort((a, b) => (a.module < b.module ? -1 : 1));
}
