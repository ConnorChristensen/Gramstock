// E8: cookable now. What is in stock against what a batch needs, over every line and level.
import { expect, test } from "bun:test";
import type { RecipeView, StockCheck, TemplatePartInput } from "@gramstock/recipes-contract/inputs";
import { newId, RecipeTemplateId, RecipeTemplatePartId } from "@gramstock/shared/ids";
import type { FoodId } from "@gramstock/shared/ids";
import { createRecipes } from "../src/recipes.ts";
import { contextFor, inputOf, make, newFixture, refusal } from "./support.ts";
import type { Fixture } from "./support.ts";

async function missingOf(fixture: Fixture, recipe: RecipeView): Promise<readonly string[] | null | undefined> {
  const all = (await fixture.recipes.cookableNow(fixture.home))?.recipes;
  return all?.find((row) => row.recipe_id === recipe.recipe.id)?.missing?.map((id) => fixture.catalog.nameOf(id));
}

async function check(fixture: Fixture, recipe: RecipeView, target: number | null = null): Promise<StockCheck> {
  const found = await fixture.recipes.checkStock(fixture.home, { id: recipe.recipe.id, target_g: target });
  return found ?? expect.unreachable("there was no stock check");
}

/** Each line as [food, in stock, have, need] in grams, plus what is missing to make the rest of a dish. */
function lines(fixture: Fixture, recipe: RecipeView, found: StockCheck) {
  return found.lines.map((line) => {
    const food = fixture.catalog.nameOf(recipe.ingredients.find((row) => row.id === line.ingredient_id)?.food_id ?? expect.unreachable("no such line"));
    if (line.status === "not_stocked") {
      return [food, "not stocked"];
    }
    const row = [food, line.in_stock / 1000, line.have / 1000, line.need / 1000];
    return line.made_from === null ? row : [...row, line.made_from.missing.map((id) => fixture.catalog.nameOf(id))];
  });
}

test("cookable when stock covers every amount; otherwise the missing foods, in the recipe's order", async () => {
  const fixture = newFixture();
  const rice = fixture.catalog.product("Test Rice");
  const beans = fixture.catalog.product("Test Beans");
  const salt = fixture.catalog.product("Test Salt");
  fixture.stock.put(rice, 500, 200);
  fixture.stock.put(beans, 100);
  const recipe = await make(fixture, "Test Stew", [[salt, 5], [beans, 400], [rice, 500]]);
  expect(await missingOf(fixture, recipe)).toEqual(["Test Salt", "Test Beans"]);
  const found = await check(fixture, recipe);
  expect(lines(fixture, recipe, found)).toEqual([
    ["Test Salt", 0, 0, 5],
    ["Test Beans", 100, 100, 400],
    ["Test Rice", 500, 500, 500],
  ]);
  expect(found.lines[2]).toMatchObject({ frozen: 200_000 });

  fixture.stock.put(salt, 5);
  fixture.stock.put(beans, 400);
  expect(await missingOf(fixture, recipe)).toEqual([]);
});

test("a food on two lines is counted once against its stock", async () => {
  const fixture = newFixture();
  const onions = fixture.catalog.product("Test Onions");
  fixture.stock.put(onions, 250);
  const recipe = await make(fixture, "Test Soup", [[onions, 200], [onions, 100]]);
  expect(await missingOf(fixture, recipe)).toEqual(["Test Onions"]);
  expect(lines(fixture, recipe, await check(fixture, recipe))).toEqual([
    ["Test Onions", 250, 250, 300],
    ["Test Onions", 250, 250, 300],
  ]);
});

test("a product and a category holding it draw on the same packages: the product has its share first", async () => {
  const fixture = newFixture();
  const dark = fixture.catalog.product("Test Dark Bar");
  const milk = fixture.catalog.product("Test Milk Bar");
  const chocolate = fixture.catalog.category("Test Chocolate", [dark, milk]);
  fixture.stock.put(dark, 100);
  const recipe = await make(fixture, "Test Cake", [[chocolate, 60], [dark, 60]]);
  // 100 g in all, 120 g needed, though each line alone would be covered.
  expect(await missingOf(fixture, recipe)).toEqual(["Test Chocolate"]);
  expect(lines(fixture, recipe, await check(fixture, recipe))).toEqual([
    ["Test Chocolate", 100, 40, 60],
    ["Test Dark Bar", 100, 60, 60],
  ]);
  fixture.stock.put(milk, 20);
  expect(await missingOf(fixture, recipe)).toEqual([]);
});

test("categories that overlap are matched as well as they can be", async () => {
  const fixture = newFixture();
  const [a, b, c] = [fixture.catalog.product("Test A"), fixture.catalog.product("Test B"), fixture.catalog.product("Test C")];
  const first = fixture.catalog.category("Test First", [a, b]);
  const second = fixture.catalog.category("Test Second", [a, c]);
  const third = fixture.catalog.category("Test Third", [b, c]);
  for (const product of [a, b, c]) {
    fixture.stock.put(product, 100);
  }
  const recipe = await make(fixture, "Test Mix", [[first, 100], [second, 100], [third, 100]]);
  expect(await missingOf(fixture, recipe)).toEqual([]);
  const more = await make(fixture, "Test More", [[first, 150], [second, 100], [third, 100]]);
  expect(await missingOf(fixture, more)).toHaveLength(1);
});

/** Test Chili uses 150 g of a stock base, itself made of 200 g carrots and 800 g water, weighing 1000 g. */
async function withBase(fixture: Fixture) {
  const carrots = fixture.catalog.product("Test Carrots");
  const water = fixture.catalog.product("Test Water");
  const onions = fixture.catalog.product("Test Onions");
  fixture.stock.neverStocked(water);
  const base = await make(fixture, "Test Base", [[carrots, 200], [water, 800]]);
  const chili = await make(fixture, "Test Chili", [[base.recipe.output_food_id, 150], [onions, 50]]);
  fixture.stock.put(onions, 50);
  return { carrots, onions, water, base, chili, dish: base.recipe.output_food_id };
}

test("E5, E8: a dish comes from its stock first, then from its own ingredients, scaled, and only those are missing", async () => {
  const fixture = newFixture();
  const { carrots, chili, dish } = await withBase(fixture);
  fixture.stock.put(dish, 50);
  // 100 g of the base still to make: a tenth of the recipe, so 20 g of carrots.
  expect(await missingOf(fixture, chili)).toEqual(["Test Carrots"]);
  expect(lines(fixture, chili, await check(fixture, chili))).toEqual([
    ["Test Base", 50, 50, 150, ["Test Carrots"]],
    ["Test Onions", 50, 50, 50],
  ]);
  fixture.stock.put(carrots, 20);
  expect(await missingOf(fixture, chili)).toEqual([]);
  expect(lines(fixture, chili, await check(fixture, chili))[0]).toEqual(["Test Base", 50, 50, 150, []]);
  fixture.stock.put(dish, 150);
  expect(lines(fixture, chili, await check(fixture, chili))[0]).toEqual(["Test Base", 150, 150, 150]);
});

test("levels nest, and a food needed at two levels is counted once", async () => {
  const fixture = newFixture();
  const { carrots, chili, dish } = await withBase(fixture);
  const sauce = await make(fixture, "Test Sauce", [[dish, 500]]);
  const roast = await make(fixture, "Test Roast", [[sauce.recipe.output_food_id, 500], [chili.recipe.output_food_id, 200], [carrots, 100]]);
  // Carrots: 100 g of its own, 100 g through the sauce's 500 g of base, 30 g through the chili's 150 g.
  fixture.stock.put(carrots, 229);
  expect(await missingOf(fixture, roast)).toEqual(["Test Carrots"]);
  fixture.stock.put(carrots, 230);
  expect(await missingOf(fixture, roast)).toEqual([]);
});

test("a dish with nothing to make it from is missing itself", async () => {
  const fixture = newFixture();
  const empty = await make(fixture, "Test Unwritten");
  const recipe = await make(fixture, "Test Pie", [[empty.recipe.output_food_id, 100]]);
  expect(await missingOf(fixture, recipe)).toEqual(["Test Unwritten"]);
});

test("optional ingredients don't count, foods never stocked are always there (B9a)", async () => {
  const fixture = newFixture();
  const water = fixture.catalog.product("Test Water");
  const chives = fixture.catalog.product("Test Chives");
  fixture.stock.neverStocked(water);
  fixture.stock.put(chives, 3);
  const made = await make(fixture, "Test Broth", [[water, 1000], [chives, 10]]);
  const input = inputOf(made);
  const recipe = await fixture.recipes.updateRecipe(fixture.home, { ...input, ingredients: input.ingredients.map((row) => ({ ...row, optional: row.food_id === chives })) });
  expect(await missingOf(fixture, recipe)).toEqual([]);
  expect(lines(fixture, recipe, await check(fixture, recipe))).toEqual([
    ["Test Water", "not stocked"],
    ["Test Chives", 3, 3, 10],
  ]);
});

test("E7: a check for another batch size uses the scaled amounts", async () => {
  const fixture = newFixture();
  const rice = fixture.catalog.product("Test Rice");
  fixture.stock.put(rice, 500);
  const recipe = await make(fixture, "Test Rice Dish", [[rice, 500]]);
  expect((await check(fixture, recipe)).missing).toEqual([]);
  expect((await check(fixture, recipe, 750)).missing).toEqual<FoodId[]>([rice]);
  expect(lines(fixture, recipe, await check(fixture, recipe, 750))).toEqual([["Test Rice", 500, 500, 750]]);
  expect(await refusal(() => fixture.recipes.checkStock(fixture.home, { id: recipe.recipe.id, target_g: 0 }))).toMatchObject({ code: "invalid_input" });
});

test("nothing is said of a recipe in a loop or without ingredients; the list asks stock once", async () => {
  const fixture = newFixture();
  const sauces = fixture.catalog.category("Test Sauces");
  const looped = await make(fixture, "Test Looped", [[sauces, 100]]);
  fixture.catalog.link(sauces, looped.recipe.output_food_id);
  const empty = await make(fixture, "Test Empty");
  fixture.stock.asked = 0;
  const all = (await fixture.recipes.cookableNow(fixture.home))?.recipes;
  expect(all).toHaveLength(2);
  expect(all).toContainEqual({ recipe_id: empty.recipe.id, missing: null });
  expect(all).toContainEqual({ recipe_id: looped.recipe.id, missing: null });
  expect(fixture.stock.asked).toBe(1);
  expect(await fixture.recipes.checkStock(fixture.home, { id: looped.recipe.id })).toBeNull();
  expect(await fixture.recipes.checkStock(fixture.home, { id: empty.recipe.id })).toBeNull();
});

test("without the stock module there is nothing to say, and with it reading needs stock:read", async () => {
  const fixture = newFixture();
  const rice = fixture.catalog.product("Test Rice");
  const recipe = await make(fixture, "Test Rice Dish", [[rice, 500]]);
  const alone = createRecipes({ storage: fixture.storage, catalog: fixture.catalog });
  expect(await alone.cookableNow(fixture.home)).toBeNull();
  expect(await alone.checkStock(fixture.home, { id: recipe.recipe.id })).toBeNull();
  const noStock = contextFor(["recipes:read", "catalog:read"]);
  expect(await refusal(() => fixture.recipes.cookableNow(noStock))).toEqual({ code: "permission_denied", permission: "stock:read" });
  expect(await refusal(() => fixture.recipes.checkStock(noStock, { id: recipe.recipe.id }))).toEqual({ code: "permission_denied", permission: "stock:read" });
});

test("E8: an expired package doesn't make a recipe cookable, an overdue one does", async () => {
  const fixture = newFixture();
  const chicken = fixture.catalog.product("Test Chicken");
  const made = await make(fixture, "Test Roast", [[chicken, 300]]);
  fixture.stock.put(chicken, 500, 0, "overdue");
  expect(await fixture.recipes.cookableNow(fixture.home)).toEqual({ recipes: [{ recipe_id: made.recipe.id, missing: [] }], templates: [] });
  fixture.stock.put(chicken, 500, 0, "expired");
  expect(await fixture.recipes.cookableNow(fixture.home)).toEqual({ recipes: [{ recipe_id: made.recipe.id, missing: [chicken] }], templates: [] });
  expect((await fixture.recipes.checkStock(fixture.home, { id: made.recipe.id }))?.missing).toEqual([chicken]);
});

/** A template of parts of one food each, and which of those foods it is missing. */
async function template(fixture: Fixture, ...parts: (readonly [FoodId, number, { optional: boolean }?])[]) {
  const sent = parts.map(([food_id, amount_each, options]): TemplatePartInput & { id: RecipeTemplatePartId } => ({ kind: "one_food", id: newId(RecipeTemplatePartId), food_id, amount_each, min_count: options?.optional === true ? 0 : 1 }));
  const id = newId(RecipeTemplateId);
  await fixture.recipes.createTemplate(fixture.home, { id, name: "Test Bowl", parts: sent });
  return async (): Promise<string[] | null> => {
    const all = await fixture.recipes.cookableNow(fixture.home);
    const row = all?.templates.find((found) => found.template_id === id) ?? expect.unreachable("the template isn't listed");
    return row.missing?.map((part) => fixture.catalog.nameOf(parts[sent.findIndex((other) => other.id === part)]?.[0] ?? expect.unreachable("no such part"))) ?? null;
  };
}

test("E12: a template is cookable when stock has one person's amount for each part with a minimum", async () => {
  const fixture = newFixture();
  const [rice, soy, seeds] = [fixture.catalog.product("Test Rice"), fixture.catalog.product("Test Soy", "ml"), fixture.catalog.product("Test Seeds")];
  const missing = await template(fixture, [rice, 80], [soy, 15], [seeds, 5, { optional: true }]);
  expect(await missing()).toEqual(["Test Rice", "Test Soy"]);
  fixture.stock.put(rice, 80);
  fixture.stock.put(soy, 14);
  expect(await missing()).toEqual(["Test Soy"]);
  fixture.stock.put(soy, 15);
  fixture.stock.asked = 0;
  expect(await missing()).toEqual([]);
  expect(fixture.stock.asked).toBe(1);
  fixture.stock.put(rice, 80, 0, "overdue");
  expect(await missing()).toEqual([]);
  fixture.stock.put(rice, 80, 0, "expired");
  expect(await missing()).toEqual(["Test Rice"]);
  expect(await (await template(fixture, [seeds, 5, { optional: true }]))()).toEqual([]);
});

test("E12: 2 to 2 with one in the house is missing, 0 to 2 with none is not", async () => {
  const fixture = newFixture();
  const [kale, peas] = [fixture.catalog.product("Test Kale"), fixture.catalog.product("Test Peas")];
  const choices = [{ food_id: kale, amount_each: 80 }, { food_id: peas, amount_each: 80 }];
  const [both, extra] = [newId(RecipeTemplatePartId), newId(RecipeTemplatePartId)];
  await fixture.recipes.createTemplate(fixture.home, { id: newId(RecipeTemplateId), name: "Test Two", parts: [{ kind: "several_foods", id: both, name: "Greens", min_count: 2, max_count: 2, choices }] });
  await fixture.recipes.createTemplate(fixture.home, { id: newId(RecipeTemplateId), name: "Test Any", parts: [{ kind: "several_foods", id: extra, name: "Greens", min_count: 0, max_count: 2, choices }] });
  const missing = async () => (await fixture.recipes.cookableNow(fixture.home))?.templates.map((row) => row.missing);
  expect(await missing()).toEqual([[both], []]);
  fixture.stock.put(kale, 80);
  expect(await missing()).toEqual([[both], []]);
  fixture.stock.put(peas, 80);
  expect(await missing()).toEqual([[], []]);
});

test("E12: a food deleted since doesn't count, though some of it is left", async () => {
  const fixture = newFixture();
  const rice = fixture.catalog.product("Test Rice");
  fixture.stock.put(rice, 80);
  const missing = await template(fixture, [rice, 80]);
  expect(await missing()).toEqual([]);
  fixture.catalog.remove(rice);
  expect(await missing()).toEqual(["Test Rice"]);
});

test("E12: a part of several foods uses each food's own amount", async () => {
  const fixture = newFixture();
  const [seeds, kimchi] = [fixture.catalog.product("Test Seeds"), fixture.catalog.product("Test Kimchi")];
  fixture.stock.put(seeds, 10);
  fixture.stock.put(kimchi, 10);
  const part = { kind: "several_foods" as const, id: newId(RecipeTemplatePartId), name: "Garnish", choices: [{ food_id: seeds, amount_each: 5 }, { food_id: kimchi, amount_each: 40 }] };
  const id = newId(RecipeTemplateId);
  const made = await fixture.recipes.createTemplate(fixture.home, { id, name: "Test Bowl", parts: [{ ...part, min_count: 1, max_count: 1 }] });
  expect((await fixture.recipes.cookableNow(fixture.home))?.templates).toEqual([{ template_id: id, missing: [] }]);
  await fixture.recipes.updateTemplate(fixture.home, { id, expected_updated_at: made.template.updated_at, name: "Test Bowl", parts: [{ ...part, min_count: 2, max_count: 2 }] });
  expect((await fixture.recipes.cookableNow(fixture.home))?.templates).toEqual([{ template_id: id, missing: [part.id] }]);
  await fixture.recipes.archiveTemplate(fixture.home, { id });
  expect((await fixture.recipes.cookableNow(fixture.home))?.templates).toEqual([]);
});

test("E12: a recipe in a template counts through its ingredients, but one in a loop only through its own stock", async () => {
  const fixture = newFixture();
  const { carrots, dish } = await withBase(fixture);
  const missing = await template(fixture, [dish, 100]);
  expect(await missing()).toEqual(["Test Base"]);
  fixture.stock.put(carrots, 20);
  expect(await missing()).toEqual([]);

  const sauces = fixture.catalog.category("Test Sauces", [carrots]);
  const looped = (await make(fixture, "Test Looped", [[sauces, 10]])).recipe.output_food_id;
  fixture.catalog.link(sauces, looped);
  const using = await template(fixture, [looped, 10]);
  expect(await using()).toEqual(["Test Looped"]);
  fixture.stock.put(looped, 10);
  expect(await using()).toEqual([]);
});
