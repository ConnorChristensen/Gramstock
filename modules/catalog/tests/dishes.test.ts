// A recipe's dish (E1, B17, B18): made, renamed and archived only through the operations for the recipes module.
import { expect, test } from "bun:test";
import { FoodId, newId } from "@gramstock/shared/ids";
import { makeCategory, makeProduct, newFixture, refusal } from "./support.ts";
import type { Fixture } from "./support.ts";

/** The types of the events `work` publishes. */
async function published(fixture: Fixture, work: () => Promise<unknown>): Promise<string[]> {
  const before = (await fixture.catalog.listEvents(fixture.home, { limit: 1000 })).length;
  await work();
  fixture.advance(1);
  return (await fixture.catalog.listEvents(fixture.home, { limit: 1000 })).slice(before).map((event) => event.type);
}

async function makeDish(fixture: Fixture, name = "Test Chili"): Promise<FoodId> {
  const id = newId(FoodId);
  await fixture.catalog.saveDish(fixture.home, { id, name });
  return id;
}

test("a dish is a loose prepared product in grams, and saving it again changes nothing", async () => {
  const fixture = newFixture();
  const id = newId(FoodId);
  const save = () => fixture.catalog.saveDish(fixture.home, { id, name: "Test Chili" });
  expect(await published(fixture, save)).toEqual(["catalog.food.created"]);
  expect(await published(fixture, save)).toEqual([]);
  const view = await fixture.catalog.getFood(fixture.home, { id });
  expect(view).toMatchObject({ kind: "product", food: { name: "Test Chili", measure: "g" }, product: { prepared: true, loose: true, brand: null, package_size: null } });
});

test("saving a dish under another name renames it", async () => {
  const fixture = newFixture();
  const id = await makeDish(fixture);
  expect(await published(fixture, () => fixture.catalog.saveDish(fixture.home, { id, name: "Test Chili 2" }))).toEqual(["catalog.food.changed"]);
  expect<string>((await fixture.catalog.getFood(fixture.home, { id })).food.name).toBe("Test Chili 2");
});

test("the ordinary operations refuse to rename or delete a dish, and change nothing", async () => {
  const fixture = newFixture();
  const id = await makeDish(fixture);
  const before = await fixture.catalog.getFood(fixture.home, { id });
  const events = await published(fixture, async () => {
    expect(await refusal(() => fixture.catalog.updateFood(fixture.home, { id, expected_updated_at: before.food.updated_at, name: "Test Other" }))).toEqual({ code: "food_is_dish", food_id: id });
    expect(await refusal(() => fixture.catalog.archiveFood(fixture.home, { id }))).toEqual({ code: "food_is_dish", food_id: id });
  });
  expect(events).toEqual([]);
  expect(await fixture.catalog.getFood(fixture.home, { id })).toEqual(before);
});

test("a dish still goes into categories", async () => {
  const fixture = newFixture();
  const id = await makeDish(fixture);
  const sauces = await makeCategory(fixture, "Test Sauces");
  await fixture.catalog.addMembership(fixture.home, { category_id: sauces, member_id: id });
  expect(await fixture.catalog.ancestors(fixture.home, { id })).toEqual([{ category: sauces, distance: 1 }]);
});

test("the dish operations refuse every other food", async () => {
  const fixture = newFixture();
  const milk = await makeProduct(fixture, "Test Milk");
  const dairy = await makeCategory(fixture, "Test Dairy");
  for (const id of [milk, dairy]) {
    expect(await refusal(() => fixture.catalog.saveDish(fixture.home, { id, name: "Test Chili" }))).toEqual({ code: "id_in_use", food_id: id });
    expect(await refusal(() => fixture.catalog.archiveDish(fixture.home, { id }))).toEqual({ code: "not_a_dish", food_id: id });
  }
});

test("an archived dish stays archived: it cannot be saved again, and archiving it again changes nothing", async () => {
  const fixture = newFixture();
  const id = await makeDish(fixture);
  const archive = () => fixture.catalog.archiveDish(fixture.home, { id });
  expect(await published(fixture, archive)).toEqual(["catalog.food.archived"]);
  expect(await published(fixture, archive)).toEqual([]);
  expect(await refusal(() => fixture.catalog.saveDish(fixture.home, { id, name: "Test Chili" }))).toEqual({ code: "food_archived", food_id: id });
});
