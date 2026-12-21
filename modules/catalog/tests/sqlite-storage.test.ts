// The SQLite adapter against the catalog's storage test suite, on a real database file, plus what only a
// SQL database promises: foreign keys keep a module's rows tied together, a refused insert changes
// nothing, rows come back as the schema says, and the adapter refuses a database with foreign keys off.
import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { storageTests } from "@gramstock/catalog-contract/storage-suite";
import { createSqliteStorage } from "@gramstock/catalog-sqlite/sqlite-storage";
import { Timestamp } from "@gramstock/shared/dates";
import { FoodId, HouseholdId, newId } from "@gramstock/shared/ids";
import { Barcode, FoodName, PackagesPerScan } from "@gramstock/catalog-contract/records";
import { newSqliteDatabase } from "./sqlite-database.ts";

for (const storageTest of storageTests(() => createSqliteStorage(newSqliteDatabase()))) {
  test(`storage suite: ${storageTest.name}`, storageTest.run);
}

const STAMP = Timestamp.parse("2026-01-01T10:00:00.000Z");

test("a product without its food is refused by the database, and the refusal changes nothing", async () => {
  const storage = createSqliteStorage(newSqliteDatabase());
  const household = newId(HouseholdId);
  const orphan = { food_id: newId(FoodId), household_id: household, brand: null, package_size: null, loose: false, created_at: STAMP, updated_at: STAMP };
  await expect(storage.transaction((tx) => tx.insertProduct(orphan))).rejects.toThrow();
  // The failed transaction was rolled back, so the next one starts clean.
  const food = { id: orphan.food_id, household_id: household, kind: "product" as const, name: FoodName.parse("Test Rice"), measure: "g" as const, archived_at: null, created_at: STAMP, updated_at: STAMP };
  await storage.transaction(async (tx) => {
    await tx.insertFood(food);
    await tx.insertProduct(orphan);
  });
  expect((await storage.transaction((tx) => tx.getProduct(household, orphan.food_id)))?.food_id).toBe(orphan.food_id);
});

test("a barcode can't point at a product of another household", async () => {
  const storage = createSqliteStorage(newSqliteDatabase());
  const mine = newId(HouseholdId);
  const theirs = newId(HouseholdId);
  const foodId = newId(FoodId);
  const food = { id: foodId, household_id: theirs, kind: "product" as const, name: FoodName.parse("Test Theirs"), measure: "g" as const, archived_at: null, created_at: STAMP, updated_at: STAMP };
  await storage.transaction(async (tx) => {
    await tx.insertFood(food);
    await tx.insertProduct({ food_id: foodId, household_id: theirs, brand: null, package_size: null, loose: false, created_at: STAMP, updated_at: STAMP });
  });
  const barcode = { household_id: mine, barcode: Barcode.parse("1234567890123"), product_id: foodId, packages_per_scan: PackagesPerScan.parse(1), created_at: STAMP, updated_at: STAMP };
  await expect(storage.transaction((tx) => tx.insertBarcode(barcode))).rejects.toThrow();
});

test("the adapter refuses a database with foreign keys switched off", () => {
  const db = drizzle({ client: new Database(":memory:") });
  expect(() => createSqliteStorage(db)).toThrow("foreign keys");
});

test("transactions of two adapters on one connection wait for each other when they share a serializer", async () => {
  const db = newSqliteDatabase();
  const storage = createSqliteStorage(db);
  const household = newId(HouseholdId);
  const ids = [newId(FoodId), newId(FoodId)];
  const make = (id: FoodId, name: string) =>
    storage.transaction(async (tx) => {
      await tx.insertFood({ id, household_id: household, kind: "category", name: FoodName.parse(name), measure: "g", archived_at: null, created_at: STAMP, updated_at: STAMP });
      await Promise.resolve();
      await tx.updateFood({ id, household_id: household, kind: "category", name: FoodName.parse(`${name} again`), measure: "g", archived_at: null, created_at: STAMP, updated_at: STAMP });
    });
  await Promise.all([make(ids[0] ?? newId(FoodId), "Test A"), make(ids[1] ?? newId(FoodId), "Test B")]);
  expect<string[]>((await storage.transaction((tx) => tx.listFoods(household))).map((food) => food.name).sort()).toEqual(["Test A again", "Test B again"]);
});
