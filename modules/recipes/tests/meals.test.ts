// F9: the stock check over a run of meals.
import { expect, test } from "bun:test";
import { uuidv7 } from "@gramstock/shared/uuid";
import { make, newFixture } from "./support.ts";
import type { Fixture } from "./support.ts";

type What = Parameters<Fixture["recipes"]["checkMeals"]>[1]["meals"][number]["what"];

/** The missing foods' names for each meal, in order. */
async function missing(fixture: Fixture, ...meals: What[]) {
  const found = await fixture.recipes.checkMeals(fixture.home, { meals: meals.map((what) => ({ id: uuidv7(), what })) });
  return found?.map((row) => row.missing?.map((id) => fixture.catalog.nameOf(id)) ?? null);
}

test("an earlier meal takes the stock first, in whichever order they come", async () => {
  const fixture = newFixture();
  const rice = fixture.catalog.product("Test Rice");
  const beans = fixture.catalog.product("Test Beans");
  const bowl = await make(fixture, "Test Bowl", [[rice, 300], [beans, 200]]);
  const pudding = await make(fixture, "Test Pudding", [[rice, 300]]);
  fixture.stock.put(rice, 500);
  fixture.stock.put(beans, 200);
  const first: What = { kind: "recipe", recipe_id: bowl.recipe.id, target_g: 500 };
  const second: What = { kind: "recipe", recipe_id: pudding.recipe.id, target_g: 300 };
  expect(await missing(fixture, first, second)).toEqual([[], ["Test Rice"]]);
  expect(await missing(fixture, second, first)).toEqual([[], ["Test Rice"]]);
  // Half the pudding fits in what the bowl leaves.
  expect(await missing(fixture, first, { ...second, target_g: 200 })).toEqual([[], []]);
});

test("a food eaten and a category share the same packages, and a short meal takes what there is", async () => {
  const fixture = newFixture();
  const basmati = fixture.catalog.product("Test Basmati");
  const rice = fixture.catalog.category("Test Rice", [basmati]);
  fixture.stock.put(basmati, 250);
  const eat = (food_id: typeof basmati, amount: number): What => ({ kind: "food", food_id, amount });
  expect(await missing(fixture, eat(rice, 200), eat(basmati, 100), eat(basmati, 1))).toEqual([[], ["Test Basmati"], ["Test Basmati"]]);
});

test("a sub-recipe counts through its ingredients, and a meal that can't be said says nothing", async () => {
  const fixture = newFixture();
  const tomato = fixture.catalog.product("Test Tomato");
  const sauce = await make(fixture, "Test Sauce", [[tomato, 500]]);
  const pasta = await make(fixture, "Test Pasta", [[sauce.recipe.output_food_id, 500]]);
  const empty = await make(fixture, "Test Empty");
  fixture.stock.put(tomato, 500);
  const cook: What = { kind: "recipe", recipe_id: pasta.recipe.id, target_g: 500 };
  expect(await missing(fixture, cook, cook, { kind: "recipe", recipe_id: empty.recipe.id, target_g: 100 })).toEqual([[], ["Test Tomato"], null]);
});
