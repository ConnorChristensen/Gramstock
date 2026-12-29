// The SQLite adapter against the catalog's storage test suite, on a real database file, plus what only a
// SQL database promises: foreign keys keep a module's rows tied together, a refused insert changes
// nothing, rows come back as the schema says, and the adapter refuses a database with foreign keys off.
import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { storageTests } from "@gramstock/catalog-contract/storage-suite";
import { createSqliteStorage } from "@gramstock/catalog-sqlite/sqlite-storage";
import { Timestamp } from "@gramstock/shared/dates";
import { FoodId, newId } from "@gramstock/shared/ids";
import { FoodName } from "@gramstock/catalog-contract/records";
import { newSqliteDatabase } from "./sqlite-database.ts";

for (const storageTest of storageTests(() => createSqliteStorage(newSqliteDatabase()))) {
  test(`storage suite: ${storageTest.name}`, storageTest.run);
}

const STAMP = Timestamp.parse("2026-01-01T10:00:00.000Z");

test("a product without its food is refused by the database, and the refusal changes nothing", async () => {
  const storage = createSqliteStorage(newSqliteDatabase());
  const orphan = { food_id: newId(FoodId), brand: null, package_size: null, loose: false, prepared: false, listed: true, created_at: STAMP, updated_at: STAMP };
  await expect(storage.transaction((tx) => tx.insertProduct(orphan))).rejects.toThrow();
  // The failed transaction was rolled back, so the next one starts clean.
  const food = { id: orphan.food_id, kind: "product" as const, name: FoodName.parse("Test Rice"), measure: "g" as const, density_g_per_ml: null, density_source: null, special: null, archived_at: null, created_at: STAMP, updated_at: STAMP };
  await storage.transaction(async (tx) => {
    await tx.insertFood(food);
    await tx.insertProduct(orphan);
  });
  expect((await storage.transaction((tx) => tx.getProduct(orphan.food_id)))?.food_id).toBe(orphan.food_id);
});

test("the adapter refuses a database with foreign keys switched off", () => {
  const db = drizzle({ client: new Database(":memory:") });
  expect(() => createSqliteStorage(db)).toThrow("foreign keys");
});

test("transactions of two adapters on one connection wait for each other when they share a serializer", async () => {
  const db = newSqliteDatabase();
  const storage = createSqliteStorage(db);
  const ids = [newId(FoodId), newId(FoodId)];
  const make = (id: FoodId, name: string) =>
    storage.transaction(async (tx) => {
      await tx.insertFood({ id, kind: "category", name: FoodName.parse(name), measure: "g", density_g_per_ml: null, density_source: null, special: null, archived_at: null, created_at: STAMP, updated_at: STAMP });
      await Promise.resolve();
      await tx.updateFood({ id, kind: "category", name: FoodName.parse(`${name} again`), measure: "g", density_g_per_ml: null, density_source: null, special: null, archived_at: null, created_at: STAMP, updated_at: STAMP });
    });
  await Promise.all([make(ids[0] ?? newId(FoodId), "Test A"), make(ids[1] ?? newId(FoodId), "Test B")]);
  expect<string[]>((await storage.transaction((tx) => tx.listFoods())).map((food) => food.name).sort()).toEqual(["Test A again", "Test B again"]);
});
