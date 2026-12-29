// I3: what is fruit or vegetables is what is in the household's two special categories (B20).
import { expect, test } from "bun:test";
import type { FoodId } from "@gramstock/shared/ids";
import { newFixture, turnOn } from "./support.ts";

async function on() {
  const fixture = newFixture();
  await turnOn(fixture);
  const fruit = fixture.world.food("Fruit", { kind: "category", special: "fruit" });
  const grams = async (id: FoodId) => {
    const { id: recipe_id } = fixture.world.recipe("Test bowl of it", [[id, 100]], { finished: 100 });
    return (await fixture.nutrition.prepareCook(fixture.home, { recipe_id })).fruit_veg;
  };
  const all = (amount: number) => ({ status: "known", range: { min: amount, avg: amount, max: amount } });
  return { ...fixture, fruit, grams, all };
}

test("a food in one of the two categories counts, at any depth, and so does the category itself", async () => {
  const { world, fruit, grams, all } = await on();
  const citrus = world.food("Test citrus", { kind: "category" });
  const [lemon, apple, bread] = [world.food("Test lemon"), world.food("Test apple"), world.food("Test bread")];
  world.put(fruit, citrus, apple);
  world.put(citrus, lemon);
  expect(await grams(lemon)).toMatchObject(all(100));
  expect(await grams(apple)).toMatchObject(all(100));
  expect(await grams(citrus)).toMatchObject(all(100));
  expect(await grams(fruit)).toMatchObject(all(100));
  expect(await grams(bread)).toMatchObject(all(0));
  // A deleted category in between still passes on what is above it (B18).
  world.archive(citrus);
  expect(await grams(lemon)).toMatchObject(all(100));
});

test("a category holding foods in and out of them is a range", async () => {
  const { world, fruit, grams } = await on();
  const snacks = world.food("Test snacks", { kind: "category" });
  const [apple, crisps] = [world.food("Test apple"), world.food("Test crisps")];
  world.put(fruit, apple);
  world.put(snacks, apple, crisps);
  expect(await grams(snacks)).toMatchObject({ status: "known", range: { min: 0, avg: 50, max: 100 } });
});

test("a dish counts by what is in it, also when it is in one of the categories", async () => {
  const { world, fruit, grams, all } = await on();
  const [apple, sugar] = [world.food("Test apple"), world.food("Test sugar")];
  world.put(fruit, apple);
  const compote = world.recipe("Test compote", [[apple, 50], [sugar, 50]], { finished: 100 });
  world.put(fruit, compote.dish);
  expect(await grams(compote.dish)).toMatchObject(all(50));
});
