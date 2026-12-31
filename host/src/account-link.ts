// `bun run account:link [name]` (A1): prints a one-time link, run by someone on the server, who can read the
// database anyway. Without a name it is for the organiser longest in the household: the one that makes the first
// account, or later a new password. With a name it is for that person.
import { IdentityFailure } from "@gramstock/identity-contract/errors";
import { createIdentity } from "@gramstock/identity/identity";
import { createSqliteStorage } from "@gramstock/identity-sqlite/sqlite-storage";
import { resolve } from "node:path";
import { loadConfig } from "./config.ts";
import { migrateAll, openDatabase } from "./database.ts";
import { setUpHousehold } from "./main.ts";
import { passwords } from "./passwords.ts";

const config = loadConfig(Bun.env);
const db = openDatabase(config.databasePath);
migrateAll(db);
const identity = createIdentity({ storage: createSqliteStorage(db), passwords, sleep: (milliseconds) => Bun.sleep(milliseconds) });
await setUpHousehold(identity, config);
const name = Bun.argv.slice(2).join(" ").trim();
try {
  const link = await identity.serverLink(name === "" ? null : name);
  console.log(`Database: ${resolve(config.databasePath)}`);
  console.log(`A link for ${link.name} to ${link.purpose === "join" ? "choose a username and password" : "choose a new password"}. It works once, for 7 days:`);
  console.log(`\n  ${config.publicUrl}/join/${link.token}\n`);
} catch (error) {
  if (!(error instanceof IdentityFailure && error.error.code === "invalid_input")) {
    throw error;
  }
  console.error(`Nobody in the household is called "${name}".`);
  process.exitCode = 1;
}
db.$client.close();
