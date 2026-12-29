// B20: the special categories every household has.
import { expect, test } from "bun:test";
import { contextFor, makeCategory, makeProduct, namesOf, newFixture, refusal } from "./support.ts";

test("B20: a household gets Fruit and Vegetable once, in its language", async () => {
  const fixture = newFixture();
  await fixture.catalog.setUp({ locale: "nl-NL" });
  await fixture.catalog.setUp({ locale: "en-US" });
  const foods = await fixture.catalog.listFoods(fixture.home);
  expect(namesOf(foods)).toEqual(["Fruit", "Groente"]);
  expect(foods.map((view) => view.food.special)).toEqual(["fruit", "vegetable"]);
});

test("B20: a category already named for one is taken for it, with what is in it; a product isn't", async () => {
  const fixture = newFixture();
  const fruit = await makeCategory(fixture, "fruit");
  const apple = await makeProduct(fixture, "Apple", [fruit]);
  await makeProduct(fixture, "Vegetable");
  await fixture.catalog.setUp({ locale: "en-US" });
  const view = await fixture.catalog.getFood(fixture.home, { id: fruit });
  expect([view.food.name, view.food.special]).toEqual(["fruit", "fruit"]);
  expect((await fixture.catalog.descendants(fixture.home, { id: fruit })).map((member) => member.food.id)).toEqual([apple]);
  expect((await fixture.catalog.listFoods(fixture.home)).filter((found) => found.food.special === "vegetable")).toHaveLength(1);
});

test("B20: a special category can be renamed, stays special, and can't be deleted", async () => {
  const fixture = newFixture();
  await fixture.catalog.setUp({ locale: "en-US" });
  const [fruit] = await fixture.catalog.listFoods(fixture.home);
  if (fruit === undefined) {
    throw new Error("no category was made");
  }
  const renamed = await fixture.catalog.updateFood(contextFor(), { id: fruit.food.id, expected_updated_at: fruit.food.updated_at, name: "Obst" });
  expect(renamed.food.special).toBe("fruit");
  expect(await refusal(() => fixture.catalog.archiveFood(fixture.home, { id: fruit.food.id }))).toMatchObject({ code: "food_is_special" });
  await fixture.catalog.setUp({ locale: "en-US" });
  expect(namesOf(await fixture.catalog.listFoods(fixture.home))).toEqual(["Obst", "Vegetable"]);
});
