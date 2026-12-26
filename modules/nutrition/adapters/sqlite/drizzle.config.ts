// drizzle-kit's settings: `bunx drizzle-kit generate` (from this folder) turns changes to `src/schema.ts`
// into a new migration in `drizzle/`. Migrations are generated, never edited by hand. It needs no database.
import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "sqlite",
  schema: "./src/schema.ts",
  out: "./drizzle",
});
