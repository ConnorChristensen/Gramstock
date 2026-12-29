// F8, F8a, E2, E5: what cooking would take from stock, what is refused before anything is written, and the
// record of a cook. Stock is a fake here; the host's tests cook against the real one.
import { expect, test } from "bun:test";
import type { CookPlan, CookRequest } from "@gramstock/recipes-contract/inputs";
import { Grams } from "@gramstock/shared/amounts/gram";
import { toNumber } from "@gramstock/shared/amounts/shared";
import { timestampFromMillis } from "@gramstock/shared/dates";
import { CookId, newId, PackageId } from "@gramstock/shared/ids";
import type { FoodId } from "@gramstock/shared/ids";
import { contextFor, draft, make, newFixture, refusal } from "./support.ts";
import type { Fixture } from "./support.ts";

const AT = timestampFromMillis(Date.parse("2026-03-01T10:00:00.000Z"));

/** What the plan takes, as `[food, amount]`. */
function takes(plan: CookPlan): [FoodId, number][] {
  return (plan.stock?.packages ?? []).map((entry) => [entry.package.product_id, toNumber(entry.amount)]);
}

function request(recipe_id: CookRequest["recipe_id"], made_g: number, rest: Partial<CookRequest> = {}): CookRequest {
  return { id: newId(CookId), recipe_id, made_g, ...rest };
}

/** A sauce of 200 g of tomatoes that weighs 200 g, and a dish of 100 g of it and 50 g of optional cheese. */
async function sauceAndDish(fixture: Fixture) {
  const tomatoes = fixture.catalog.product("Test Tomatoes");
  const cheese = fixture.catalog.product("Test Cheese");
  const sauce = await make(fixture, "Test Sauce", [[tomatoes, 200]]);
  const dishInput = draft("Test Bake", [[sauce.recipe.output_food_id, 100], [cheese, 50]]);
  const [first, second] = dishInput.ingredients;
  if (first === undefined || second === undefined) {
    throw new Error("the draft has two lines");
  }
  const dish = await fixture.recipes.createRecipe(fixture.home, { ...dishInput, ingredients: [first, { ...second, optional: true }] });
  return { tomatoes, cheese, sauce, dish };
}

test("F8: the plan takes each ingredient, optional ones too, scaled to the batch asked for", async () => {
  const fixture = newFixture();
  const rice = fixture.catalog.product("Test Rice");
  const herbs = fixture.catalog.product("Test Herbs");
  fixture.stock.put(rice, 1000);
  const made = await fixture.recipes.createRecipe(fixture.home, draft("Test Rice Bowl", [[rice, 300], [herbs, 5]]));

  const plan = await fixture.recipes.planCook(fixture.home, { id: made.recipe.id, target_g: 610 });
  expect(takes(plan)).toEqual([[rice, 600]]);
  expect(plan.stock?.nothing).toEqual([{ food_id: herbs, for_dish: null }]);
  expect(plan.stock?.shortfalls).toEqual([{ food_id: herbs, amount: Grams.parse(10_000) }]);
});

test("E5: a sub-recipe comes from its own stock first, and only the rest is made from its ingredients", async () => {
  const fixture = newFixture();
  const { tomatoes, cheese, sauce, dish } = await sauceAndDish(fixture);
  fixture.stock.put(tomatoes, 500);
  fixture.stock.put(cheese, 20);
  fixture.stock.put(sauce.recipe.output_food_id, 60);

  const plan = await fixture.recipes.planCook(fixture.home, { id: dish.recipe.id });
  expect(takes(plan)).toEqual([[sauce.recipe.output_food_id, 60], [cheese, 20], [tomatoes, 40]]);
  expect(plan.stock?.packages.map((entry) => entry.for_dish)).toEqual([null, null, sauce.recipe.output_food_id]);
  // The cheese is optional: that there isn't enough of it is no shortfall.
  expect(plan.stock?.shortfalls).toEqual([]);
});

test("F8: without the recipe's ingredients in stock the plan says nothing is taken", async () => {
  const fixture = newFixture();
  const made = await make(fixture, "Test Toast");
  const plan = await fixture.recipes.planCook(fixture.home, { id: made.recipe.id });
  expect([plan.target_g, plan.stock?.packages, plan.stock?.nothing]).toEqual([null, [], []]);
  expect(await refusal(() => fixture.recipes.planCook(fixture.home, { id: made.recipe.id, target_g: 10 }))).toEqual({ code: "no_finished_weight", recipe_id: made.recipe.id });
});

test("planning a cook needs to read stock; a deleted recipe and one in a loop can't be cooked", async () => {
  const fixture = newFixture();
  const made = await make(fixture, "Test Toast");
  const reader = contextFor(["recipes:read", "catalog:read"]);
  expect(await refusal(() => fixture.recipes.planCook(reader, { id: made.recipe.id }))).toEqual({ code: "permission_denied", permission: "stock:read" });
  await fixture.recipes.archiveRecipe(fixture.home, { id: made.recipe.id });
  expect(await refusal(() => fixture.recipes.planCook(fixture.home, { id: made.recipe.id }))).toEqual({ code: "recipe_archived", recipe_id: made.recipe.id });
});

test("what couldn't be finished is refused before anything is written", async () => {
  const fixture = newFixture();
  const rice = fixture.catalog.product("Test Rice");
  const made = await make(fixture, "Test Rice Bowl", [[rice, 300]]);
  const id = made.recipe.id;
  const dish = made.recipe.output_food_id;
  const leftovers = { package_id: newId(PackageId), frozen: false, date: "2026-03-05", date_is_default: false };
  const refused = (rest: Partial<CookRequest>) => refusal(() => fixture.recipes.checkCook(fixture.home, request(id, 300, rest)));

  await fixture.recipes.checkCook(fixture.home, request(id, 300, { eaten_g: 100, leftovers }));
  await fixture.recipes.checkCook(fixture.home, request(id, 300, { eaten_g: 300 }));
  expect(await refused({ eaten_g: 301 })).toEqual({ code: "eaten_more_than_made" });
  expect(await refused({ eaten_g: 100 })).toEqual({ code: "leftovers_mismatch" });
  expect(await refused({ eaten_g: 300, leftovers })).toEqual({ code: "leftovers_mismatch" });
  expect(await refused({ eaten_g: 0, leftovers: { ...leftovers, date: null } })).toEqual({ code: "stock_refused", refusal: { code: "date_required", product_id: dish } });
  fixture.stock.shelf(dish, { date_type: "none" });
  expect(await refused({ eaten_g: 0, leftovers })).toEqual({ code: "stock_refused", refusal: { code: "food_does_not_expire", product_id: dish } });
  // A dish that is never kept in stock has no leftovers.
  fixture.stock.neverStocked(dish);
  await fixture.recipes.checkCook(fixture.home, request(id, 300, { eaten_g: 0 }));
});

test("E2: a cook can save what was made as the finished weight, only while that is estimated", async () => {
  const fixture = newFixture();
  const made = await make(fixture, "Test Toast");
  const input = { id: newId(CookId), recipe_id: made.recipe.id, made_g: 450, save_finished_weight: true, cooked_at: AT };

  const cook = await fixture.recipes.recordCook(fixture.home, input);
  expect(toNumber(cook.batch_g)).toBe(450);
  const view = await fixture.recipes.getRecipe(fixture.home, { id: made.recipe.id });
  expect([view.finished.estimated, view.finished.weight_g === null ? null : toNumber(view.finished.weight_g)]).toEqual([false, 450]);
  expect(view.last_cook).toEqual(cook);
  expect(await refusal(() => fixture.recipes.checkCook(fixture.home, request(made.recipe.id, 500, { save_finished_weight: true, leftovers: { package_id: newId(PackageId), frozen: false, date: "2026-03-05", date_is_default: false } })))).toEqual({ code: "finished_weight_known", recipe_id: made.recipe.id });
});

test("a cook is recorded once, and undoing it leaves the one before as the last", async () => {
  const fixture = newFixture();
  const made = await make(fixture, "Test Toast");
  const record = (id: CookId, made_g = 100) => fixture.recipes.recordCook(fixture.home, { id, recipe_id: made.recipe.id, made_g, cooked_at: timestampFromMillis(Date.parse(AT) + (made_g - 100)) });

  const first = await record(newId(CookId));
  const second = await record(newId(CookId), 200);
  expect(await record(second.id, 200)).toEqual(second);
  expect(await refusal(() => record(second.id, 300))).toEqual({ code: "id_in_use", id: second.id });
  expect((await fixture.recipes.listRecipes(fixture.home))[0]?.last_cook?.id).toBe(second.id);

  const undone = await fixture.recipes.markCookUndone(fixture.home, { cook_id: second.id });
  expect(undone.undone_at).not.toBeNull();
  expect(await fixture.recipes.markCookUndone(fixture.home, { cook_id: second.id })).toEqual(undone);
  expect((await fixture.recipes.getRecipe(fixture.home, { id: made.recipe.id })).last_cook).toEqual(first);
  const types = (await fixture.recipes.listEvents(fixture.home, {})).map((event) => event.type);
  expect(types.filter((type) => type.startsWith("recipes.cook."))).toEqual(["recipes.cook.recorded", "recipes.cook.recorded", "recipes.cook.undone"]);
});

test("F8a: why a cook can't be undone is stock's reason", async () => {
  const fixture = newFixture();
  const made = await make(fixture, "Test Toast");
  const id = newId(CookId);
  expect(await refusal(() => fixture.recipes.checkUndo(fixture.home, { cook_id: id }))).toEqual({ code: "cook_not_found", cook_id: id });
  await fixture.recipes.recordCook(fixture.home, { id, recipe_id: made.recipe.id, made_g: 100, cooked_at: AT });
  expect(await fixture.recipes.checkUndo(fixture.home, { cook_id: id })).toEqual({ blocked: null });
  const why = { code: "cook_leftovers_touched" as const, package_id: newId(PackageId), product_id: made.recipe.output_food_id };
  fixture.stock.blocked.set(id, why);
  expect(await fixture.recipes.checkUndo(fixture.home, { cook_id: id })).toEqual({ blocked: why });
  expect((await fixture.recipes.getRecipe(fixture.home, { id: made.recipe.id })).recipe).toEqual(made.recipe);
});

test("D7a, E8a: a package past its date is planned only when the batch needs it, and left out once declined", async () => {
  const fixture = newFixture();
  const beans = fixture.catalog.product("Test Beans");
  const herbs = fixture.catalog.product("Test Herbs");
  const old = fixture.stock.put(beans, 500, 0, "overdue");
  const oldHerbs = fixture.stock.put(herbs, 10, 0, "expired");
  const input = draft("Test Stew", [[beans, 300], [herbs, 5]]);
  const [first, second] = input.ingredients;
  if (first === undefined || second === undefined) {
    throw new Error("the draft has two lines");
  }
  const made = await fixture.recipes.createRecipe(fixture.home, { ...input, ingredients: [first, { ...second, optional: true }] });

  const plan = await fixture.recipes.planCook(fixture.home, { id: made.recipe.id });
  expect(plan.stock?.packages.map((entry) => [entry.package.id, entry.past, entry.optional])).toEqual([[old, "overdue", false], [oldHerbs, "expired", true]]);
  const declined = await fixture.recipes.planCook(fixture.home, { id: made.recipe.id, without: [old, oldHerbs] });
  expect([declined.stock?.packages, declined.stock?.shortfalls]).toEqual([[], [{ food_id: beans, amount: Grams.parse(300_000) }]]);
});

test("D7a, E5: a sub-recipe's dish past its date is made afresh if it can be, and else used", async () => {
  const fixture = newFixture();
  const { tomatoes, sauce, dish } = await sauceAndDish(fixture);
  const sauceDish = sauce.recipe.output_food_id;
  fixture.stock.put(sauceDish, 100, 0, "overdue");
  fixture.stock.put(tomatoes, 500);
  const pasts = async (without: PackageId[] = []) => ((await fixture.recipes.planCook(fixture.home, { id: dish.recipe.id, without })).stock?.packages ?? []).map((entry) => [entry.package.product_id, toNumber(entry.amount), entry.past]);
  expect(await pasts()).toEqual([[tomatoes, 100, null]]);

  fixture.stock.put(tomatoes, 60);
  expect(await pasts()).toEqual([[sauceDish, 100, "overdue"]]);
  const leftover = fixture.stock.put(sauceDish, 100, 0, "overdue");
  expect(await pasts([leftover])).toEqual([[tomatoes, 60, null]]);
});

test("F8: a row asks which product only when more than one of its category is in stock", async () => {
  const fixture = newFixture();
  const cheddar = fixture.catalog.product("Test Cheddar");
  const gouda = fixture.catalog.product("Test Gouda");
  const cheese = fixture.catalog.category("Test Cheese", [cheddar, gouda]);
  const made = await make(fixture, "Test Toast", [[cheese, 100]]);
  const row = async () => (await fixture.recipes.planCook(fixture.home, { id: made.recipe.id })).rows[0];

  expect((await row())?.fill).toEqual({ food_id: cheese, amount: Grams.parse(100_000) });
  fixture.stock.put(cheddar, 500);
  expect((await row())?.fill).toEqual({ food_id: cheddar, amount: Grams.parse(100_000) });
  fixture.stock.put(gouda, 30);
  expect((await row())?.fill).toBeNull();
  expect((await row())?.choices.map((choice) => choice.food_id)).toEqual([cheddar, gouda]);
  const plan = await fixture.recipes.planCook(fixture.home, { id: made.recipe.id });
  expect(plan.held.map((held) => [held.food_id, toNumber(held.amount)])).toEqual([[cheddar, 500], [gouda, 30], [cheese, 530]]);
});

test("F8: the plan takes what was used, swapped, extra and left out, and leaves the recipe alone", async () => {
  const fixture = newFixture();
  const beef = fixture.catalog.product("Test Beef");
  const pork = fixture.catalog.product("Test Pork");
  const beans = fixture.catalog.product("Test Beans");
  const flour = fixture.catalog.product("Test Flour");
  fixture.stock.put(beef, 1000);
  fixture.stock.put(pork, 1000);
  fixture.stock.put(beans, 1000);
  const made = await make(fixture, "Test Chili", [[beef, 500], [beans, 200]]);

  const plan = await fixture.recipes.planCook(fixture.home, {
    id: made.recipe.id,
    used: [
      { for_food: beef, food_id: pork, amount: 300 },
      { for_food: null, food_id: flour, amount: 10 },
    ],
  });
  expect(takes(plan)).toEqual([[pork, 300]]);
  expect(plan.stock?.shortfalls).toEqual([{ food_id: flour, amount: Grams.parse(10_000) }]);
  expect(plan.rows.map((each) => each.food_id)).toEqual([beef, beans]);
  expect((await fixture.recipes.getRecipe(fixture.home, { id: made.recipe.id })).ingredients.map((each) => each.food_id)).toEqual([beef, beans]);
  expect(await refusal(() => fixture.recipes.planCook(fixture.home, { id: made.recipe.id, used: [{ for_food: flour, food_id: pork, amount: 1 }] }))).toEqual({ code: "invalid_input", field: "used.0.for_food", reason: "not_in_recipe" });
});

test("D11: what is short of a swapped optional ingredient is no shortfall", async () => {
  const fixture = newFixture();
  const { cheese, sauce, dish } = await sauceAndDish(fixture);
  fixture.stock.put(sauce.recipe.output_food_id, 100);
  const herbs = fixture.catalog.product("Test Herbs");
  const plan = await fixture.recipes.planCook(fixture.home, { id: dish.recipe.id, used: [{ for_food: cheese, food_id: herbs, amount: 40 }] });
  expect(plan.stock?.shortfalls).toEqual([]);
});

test("F8: a cook that says what was used has stock pick the packages, and too much is a shortfall", async () => {
  const fixture = newFixture();
  const beef = fixture.catalog.product("Test Beef");
  const flour = fixture.catalog.product("Test Flour");
  const held = fixture.stock.put(beef, 200);
  const made = await make(fixture, "Test Chili", [[beef, 500]]);
  const leftovers = { package_id: newId(PackageId), frozen: false, date: "2026-03-05", date_is_default: false };
  const used = [
    { for_food: beef, food_id: beef, amount: 300 },
    { for_food: null, food_id: flour, amount: 10 },
  ];

  const takes = await fixture.recipes.checkCook(fixture.home, request(made.recipe.id, 500, { used, leftovers }));
  expect(takes.deductions.map((each) => [each.package_id, each.amount])).toEqual([[held, 200]]);
  expect(takes.shortfalls).toEqual([
    { food_id: beef, amount: 100 },
    { food_id: flour, amount: 10 },
  ]);
  expect(await refusal(() => fixture.recipes.checkCook(fixture.home, request(made.recipe.id, 500, { used, leftovers, shortfalls: [{ food_id: beef, amount: 1 }] })))).toEqual({ code: "invalid_input", field: "deductions", reason: "used_is_given" });
});
