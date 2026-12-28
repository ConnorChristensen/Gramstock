// Tests of the same product (B15): refused when created or changed, wherever that is done.
import { expect, test } from "bun:test";
import { FoodId, newId } from "@gramstock/shared/ids";
import { newFixture, refusal } from "./support.ts";
import type { Fixture } from "./support.ts";

const BAR = { name: "Test Dark Bar", measure: "g" as const, brand: "Test Dairy", package_size: 100 };

async function make(fixture: Fixture, changes: Partial<{ name: string; measure: "g" | "ml"; brand: string | null; package_size: number | null; loose: boolean }> = {}): Promise<FoodId> {
  const id = newId(FoodId);
  await fixture.catalog.createFood(fixture.home, { kind: "product", id, ...BAR, ...changes });
  return id;
}

test("B15: the same name, brand, size and measure is refused, ignoring case and extra spaces", async () => {
  const fixture = newFixture();
  const first = await make(fixture);
  expect(await refusal(() => make(fixture, { name: "test  dark bar", brand: "TEST DAIRY" }))).toEqual({ code: "product_exists", product_id: first });
  await make(fixture, { package_size: 200 });
  await make(fixture, { brand: null });
  await make(fixture, { measure: "ml" });
  await make(fixture, { name: "Test Dark Bär" });
});

test("B15: among loose products the name alone decides, apart from packaged ones", async () => {
  const fixture = newFixture();
  await make(fixture);
  const loose = await make(fixture, { loose: true, brand: null, package_size: null });
  expect(await refusal(() => make(fixture, { loose: true, brand: null, package_size: null, measure: "ml" }))).toEqual({ code: "product_exists", product_id: loose });
});

test("B15: the same create again succeeds, and deleted products and dishes don't count", async () => {
  const fixture = newFixture();
  const first = await make(fixture);
  await fixture.catalog.createFood(fixture.home, { kind: "product", id: first, ...BAR });
  await fixture.catalog.archiveFood(fixture.home, { id: first });
  await make(fixture);
  await fixture.catalog.saveDish(fixture.home, { id: newId(FoodId), name: "Test Soup" });
  await fixture.catalog.saveDish(fixture.home, { id: newId(FoodId), name: "Test Soup" });
  await make(fixture, { name: "Test Soup", loose: true, brand: null, package_size: null });
});

test("B15: an edit into a product there is already is refused, and the query says so beforehand", async () => {
  const fixture = newFixture();
  const first = await make(fixture);
  const second = await make(fixture, { package_size: 200 });
  const { food } = await fixture.catalog.getFood(fixture.home, { id: second });
  const ask = async (id: FoodId, size: number) => (await fixture.catalog.findSameProduct(fixture.home, { id, ...BAR, package_size: size }))?.food.id ?? null;
  expect(await ask(second, 100)).toBe(first);
  expect(await ask(second, 200)).toBeNull();
  expect(await ask(newId(FoodId), 200)).toBe(second);
  expect(await refusal(() => fixture.catalog.updateFood(fixture.home, { id: second, expected_updated_at: food.updated_at, package_size: 100 }))).toEqual({ code: "product_exists", product_id: first });
  await fixture.catalog.updateFood(fixture.home, { id: second, expected_updated_at: food.updated_at, name: "TEST DARK BAR" });
});
