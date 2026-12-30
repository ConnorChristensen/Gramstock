// The host's database: one SQLite file, opened the way every storage adapter expects (foreign keys on,
// write-ahead log, a wait for locks) and migrated on start: the host's own tables first, then each
// module's, each with its own record of what it has applied, so modules upgrade independently (ERD rule
// 6.7). The registry (`host_module`) is brought up to date with what is installed.
import { Database } from "bun:sqlite";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/bun-sqlite";
import type { SQLiteBunDatabase } from "drizzle-orm/bun-sqlite";
import { migrate } from "drizzle-orm/bun-sqlite/migrator";
import { z } from "zod";
import { AI_CONTRACT_VERSION } from "@gramstock/ai-contract/routes";
import { CATALOG_CONTRACT_VERSION } from "@gramstock/catalog-contract/routes";
import { IDENTITY_CONTRACT_VERSION } from "@gramstock/identity-contract/routes";
import { NUTRITION_CONTRACT_VERSION } from "@gramstock/nutrition-contract/routes";
import { PLANNER_CONTRACT_VERSION } from "@gramstock/planner-contract/routes";
import { RECIPES_CONTRACT_VERSION } from "@gramstock/recipes-contract/routes";
import { SHOPPING_CONTRACT_VERSION } from "@gramstock/shopping-contract/routes";
import { STOCK_CONTRACT_VERSION } from "@gramstock/stock-contract/routes";
import { timestampFromMillis } from "@gramstock/shared/dates";
import type { ModuleName } from "@gramstock/shared/request-context";
import { backUp, riskyMigrations } from "./backup.ts";
import { hostModule } from "./schema.ts";

/** The Drizzle database over one `bun:sqlite` connection, with the connection (`$client`) to close it. */
export type HostDatabase = SQLiteBunDatabase & { readonly $client: Database };

/** Opens (and creates, with its folder) the database file; `:memory:` keeps nothing. */
export function openDatabase(path: string): HostDatabase {
  if (path !== ":memory:") {
    mkdirSync(dirname(path), { recursive: true });
  }
  const db = drizzle({ client: new Database(path, { create: true }) });
  if (path !== ":memory:") {
    db.run(sql`PRAGMA journal_mode = WAL`);
  }
  db.run(sql`PRAGMA foreign_keys = ON`);
  db.run(sql`PRAGMA busy_timeout = 5000`);
  return db;
}

/** The migrations of an adapter package: its `drizzle/` folder, which sits beside its `src/` (found through the package's `schema` export). */
function migrationsFolderOf(adapter: string): string {
  const schema = Bun.fileURLToPath(import.meta.resolve(`${adapter}/schema`));
  return join(dirname(dirname(schema)), "drizzle");
}

interface InstalledModule {
  readonly module: ModuleName;
  readonly contractVersion: string;
  /** The adapter package that has the module's migrations. */
  readonly adapter: string;
}

/** The modules this host mounts. */
const INSTALLED: readonly InstalledModule[] = [
  { module: "identity", contractVersion: IDENTITY_CONTRACT_VERSION, adapter: "@gramstock/identity-sqlite" },
  { module: "catalog", contractVersion: CATALOG_CONTRACT_VERSION, adapter: "@gramstock/catalog-sqlite" },
  { module: "stock", contractVersion: STOCK_CONTRACT_VERSION, adapter: "@gramstock/stock-sqlite" },
  { module: "recipes", contractVersion: RECIPES_CONTRACT_VERSION, adapter: "@gramstock/recipes-sqlite" },
  { module: "nutrition", contractVersion: NUTRITION_CONTRACT_VERSION, adapter: "@gramstock/nutrition-sqlite" },
  { module: "planner", contractVersion: PLANNER_CONTRACT_VERSION, adapter: "@gramstock/planner-sqlite" },
  { module: "shopping", contractVersion: SHOPPING_CONTRACT_VERSION, adapter: "@gramstock/shopping-sqlite" },
  { module: "ai", contractVersion: AI_CONTRACT_VERSION, adapter: "@gramstock/ai-sqlite" },
];

const Count = z.array(z.object({ applied: z.number() }));

/** How many migrations of a module have been applied: its schema version. */
function appliedMigrations(db: HostDatabase, module: ModuleName): number {
  const [row] = Count.parse(db.all(sql.raw(`SELECT count(*) AS applied FROM ${module}_migrations`)));
  return row?.applied ?? 0;
}

const HOST_MIGRATIONS = { migrationsFolder: join(import.meta.dir, "..", "drizzle"), migrationsTable: "host_migrations" };

function migrationsOf(installed: InstalledModule) {
  return { migrationsFolder: migrationsFolderOf(installed.adapter), migrationsTable: `${installed.module}_migrations` };
}

/**
 * Applies every pending migration of the host and of each module, and records the modules in the registry. If one of them could
 * damage data, the database is backed up first; without a good backup nothing is migrated.
 */
export function migrateAll(db: HostDatabase, now: () => number = Date.now): void {
  const risky = [HOST_MIGRATIONS, ...INSTALLED.map(migrationsOf)].flatMap(({ migrationsFolder, migrationsTable }) => riskyMigrations(db.$client, migrationsFolder, migrationsTable));
  if (risky.length > 0 && db.$client.filename !== ":memory:") {
    console.log(`Backed up to ${backUp(db.$client, now)} before migrating: ${risky.join(", ")}`);
  }

  migrate(db, HOST_MIGRATIONS);
  for (const installed of INSTALLED) {
    migrate(db, migrationsOf(installed));
    const row = {
      module: installed.module,
      contract_version: installed.contractVersion,
      schema_version: appliedMigrations(db, installed.module),
      base_url: null,
      installed_at: timestampFromMillis(now()),
    };
    db.insert(hostModule)
      .values(row)
      .onConflictDoUpdate({ target: hostModule.module, set: { contract_version: row.contract_version, schema_version: row.schema_version } })
      .run();
  }
}
