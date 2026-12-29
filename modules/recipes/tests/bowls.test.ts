// F14: a template filled for a meal, and the recipe that meal gets: what fills it once earlier meals have had their
// share, what is refused, repeats, and what stays out of the lists.
import { expect, test } from "bun:test";
import type { BowlRecipe, FilledTemplate, FillTemplateInput, PrepareBowlInput } from "@gramstock/recipes-contract/inputs";
import { gram } from "@gramstock/shared/amounts/gram";
import { toNumber } from "@gramstock/shared/amounts/shared";
import { LocalDate } from "@gramstock/shared/dates";
import { CookId, FoodId, newId, PlanEntryId, RecipeId, RecipeTemplateId, RecipeTemplatePartId } from "@gramstock/shared/ids";
import { contextFor, group, inputOf, make, newFixture, refusal } from "./support.ts";
import type { Fixture } from "./support.ts";
import { isUsable } from "../src/usable.ts";

const DAY = 86_400_000;
const on = LocalDate.parse("2026-03-06");

/** 150 g of salmon or tofu, 80 g of rice with instructions, and 10 ml of soy sauce if there is any. */
async function bowl(fixture: Fixture, name = "Test Rice Bowl") {
  const { catalog, recipes, home } = fixture;
  const foods = { salmon: catalog.product("Test Salmon"), tofu: catalog.product("Test Tofu"), rice: catalog.product("Test Rice"), soy: catalog.product("Test Soy Sauce", "ml") };
  const parts = { protein: newId(RecipeTemplatePartId), rice: newId(RecipeTemplatePartId), soy: newId(RecipeTemplatePartId) };
  const view = await recipes.createTemplate(home, {
    id: newId(RecipeTemplateId),
    name,
    type: "main",
    parts: [
      group([[foods.salmon, 150], [foods.tofu, 120]], { id: parts.protein, name: "Protein" }),
      group([[foods.rice, 80]], { id: parts.rice, instructions: "Cook the rice." }),
      group([[foods.soy, 10]], { id: parts.soy, min_count: 0 }),
    ],
  });
  const fill = (people = 2, before: FillTemplateInput["before"] = []): Promise<FilledTemplate> => recipes.fillTemplate(home, { template_id: view.template.id, on, people, before });
  const input = (changes: Partial<PrepareBowlInput> = {}) => ({
    recipe_id: newId(RecipeId),
    output_food_id: newId(FoodId),
    template_id: view.template.id,
    template_updated_at: view.template.updated_at,
    date: on,
    people: 2,
    parts: [{ part_id: parts.protein, food_ids: [foods.salmon] }, { part_id: parts.rice, food_ids: [foods.rice] }],
    ...changes,
  });
  const plan = async (changes: Partial<PrepareBowlInput> = {}): Promise<BowlRecipe> => {
    const made = await recipes.prepareBowl(home, input(changes));
    await recipes.createBowl(home, made);
    return made;
  };
  return { foods, parts, view, fill, input, plan };
}

test("a template is filled for everyone from what is in the house; a part with a minimum of 0 and no food is left out", async () => {
  const fixture = newFixture();
  const { foods, parts, fill, view } = await bowl(fixture);
  fixture.stock.put(foods.tofu, 250);
  fixture.stock.put(foods.salmon, 200);
  fixture.stock.put(foods.rice, 500);
  const filled = await fill();
  expect(filled.template).toEqual(view.template);
  expect(filled.parts.map((part) => [part.id, part.picks])).toEqual([[parts.protein, [foods.tofu]], [parts.rice, [foods.rice]], [parts.soy, []]]);
  // 200 g of salmon is enough for one person, not for two.
  const salmon = filled.parts[0]?.choices.find((choice) => choice.food_id === foods.salmon);
  expect(salmon).toMatchObject({ need: gram.of(300), left: gram.of(200), in_stock: gram.of(200), relies_on: null, missing: [foods.salmon] });
  expect(Number(salmon?.each)).toBe(150);
  fixture.stock.put(foods.soy, 15);
  expect((await fill(1)).parts[2]?.picks).toEqual([foods.soy]);
  expect((await fill(2)).parts[2]?.picks).toEqual([]);
});

test("F9: the meals before it take their share, a bowl among them, and what they leave is said", async () => {
  const fixture = newFixture();
  const { foods, fill, plan } = await bowl(fixture);
  fixture.stock.put(foods.salmon, 300);
  fixture.stock.put(foods.tofu, 300);
  fixture.stock.put(foods.rice, 500);
  fixture.stock.dated(foods.salmon, "2026-03-07");
  fixture.stock.dated(foods.tofu, "2026-03-09");
  expect((await fill()).parts[0]?.picks).toEqual([foods.salmon]);
  const earlier = await plan();
  const [protein] = (await fill(2, [{ id: newId(PlanEntryId), what: { kind: "recipe", recipe_id: earlier.recipe_id, target_g: earlier.portion_g * 2 } }])).parts;
  expect(protein?.picks).toEqual([foods.tofu]);
  expect(protein?.choices.find((choice) => choice.food_id === foods.salmon)).toMatchObject({ in_stock: 300_000, left: 0, relies_on: null });
  const eaten = { id: newId(PlanEntryId), what: { kind: "food" as const, food_id: foods.tofu, amount: 100 } };
  expect((await fill(2, [eaten])).parts[0]?.choices.find((choice) => choice.food_id === foods.tofu)).toMatchObject({ left: 200_000, relies_on: null });
});

test("D7a: a food past its date by that day is taken only when nothing else covers everyone", async () => {
  const fixture = newFixture();
  const { foods, fill } = await bowl(fixture);
  fixture.stock.put(foods.salmon, 300);
  fixture.stock.dated(foods.salmon, "2026-03-05");
  expect((await fill()).parts[0]).toMatchObject({ picks: [foods.salmon] });
  expect((await fill()).parts[0]?.choices[0]).toMatchObject({ relies_on: "past_date", date: "2026-03-05" });
  fixture.stock.put(foods.tofu, 300);
  expect((await fill()).parts[0]?.picks).toEqual([foods.tofu]);
});

test("F15: logging a template offers what is in the house, and fills in only a group that can be one food", async () => {
  const fixture = newFixture();
  const { catalog, stock, recipes, home } = fixture;
  const { foods, parts, view } = await bowl(fixture);
  const ask = async () => (await recipes.templateMeal(home, { id: view.template.id })).groups.map((group) => [group.part_id, group.fill, group.choices.map((choice) => [choice.food_id, choice.in_stock])]);
  stock.put(foods.salmon, 200);
  stock.put(foods.tofu, 250);
  stock.put(foods.rice, 500);
  // Two proteins in the house are a question; one rice isn't; soy sauce can only be soy sauce, though there is none.
  expect(await ask()).toEqual([
    [parts.protein, null, [[foods.salmon, 200], [foods.tofu, 250]]],
    [parts.rice, foods.rice, [[foods.rice, 500]]],
    [parts.soy, foods.soy, [[foods.soy, 0]]],
  ]);
  // With none of a group's foods in the house, they are all offered: one of them went in all the same.
  stock.put(foods.salmon, 0);
  stock.put(foods.tofu, 0);
  expect((await ask())[0]).toEqual([parts.protein, null, [[foods.salmon, 0], [foods.tofu, 0]]]);
  // What is never kept is there to be used.
  stock.neverStocked(foods.tofu);
  expect((await ask())[0]).toEqual([parts.protein, foods.tofu, [[foods.tofu, null]]]);
  expect(catalog.foods.size).toBe(4);
});

test("F15: a logged template's recipe belongs to its meal, and says which template it came from", async () => {
  const fixture = newFixture();
  const { recipes, home } = fixture;
  const { foods, view } = await bowl(fixture);
  const id = newId(RecipeId);
  await recipes.createMealRecipe(home, { recipe_id: id, output_food_id: newId(FoodId), name: view.template.name, date: on, template_id: view.template.id, ingredients: [{ food_id: foods.tofu, amount: 260 }] });
  expect((await recipes.getRecipe(home, { id })).recipe).toMatchObject({ from_template_id: view.template.id, of_meal: false, name: "Test Rice Bowl" });
  expect(await recipes.listRecipes(home)).toEqual([]);
  const unknown = newId(RecipeTemplateId);
  expect(await refusal(() => recipes.createMealRecipe(home, { recipe_id: newId(RecipeId), output_food_id: newId(FoodId), name: "Test Bowl", date: on, template_id: unknown, ingredients: [{ food_id: foods.tofu, amount: 1 }] }))).toEqual({ code: "template_not_found", template_id: unknown });
});

test("a recipe's dish fills a part when its ingredients are there, and says what it lacks when they aren't", async () => {
  const fixture = newFixture();
  const { catalog, stock, recipes, home } = fixture;
  const [soy, sesame] = [catalog.product("Test Soy"), catalog.product("Test Sesame Oil")];
  const sauce = (await make(fixture, "Test Sauce", [[soy, 50], [sesame, 50]])).recipe.output_food_id;
  const template = newId(RecipeTemplateId);
  await recipes.createTemplate(home, { id: template, name: "Test Bowl", type: "main", parts: [group([[sauce, 30]])] });
  const choice = async () => (await recipes.fillTemplate(home, { template_id: template, on, people: 2, before: [] })).parts[0]?.choices[0];
  stock.put(soy, 100);
  expect(await choice()).toMatchObject({ relies_on: null, missing: [sesame] });
  stock.put(sesame, 100);
  expect(await choice()).toMatchObject({ relies_on: "fresh", missing: [], in_stock: 0 });
});

test("a food deleted since isn't offered, and a deleted template can't be filled", async () => {
  const fixture = newFixture();
  const { foods, view, fill } = await bowl(fixture);
  fixture.catalog.remove(foods.salmon);
  expect((await fill()).parts[0]?.choices.map((choice) => choice.food_id)).toEqual([foods.tofu]);
  fixture.catalog.remove(foods.tofu);
  expect((await fill()).parts[0]).toMatchObject({ picks: [], choices: [] });
  await fixture.recipes.archiveTemplate(fixture.home, { id: view.template.id });
  expect(await refusal(() => fill())).toEqual({ code: "template_archived", template_id: view.template.id });
});

test("a bowl's recipe holds everyone's amounts, a step per part, and a dish named with the date", async () => {
  const fixture = newFixture();
  const { foods, parts, view, input } = await bowl(fixture);
  const made = await fixture.recipes.prepareBowl(fixture.home, input({ parts: [{ part_id: parts.soy, food_ids: [foods.soy] }, { part_id: parts.rice, food_ids: [foods.rice] }, { part_id: parts.protein, food_ids: [foods.tofu] }] }));
  expect(made).toMatchObject({ name: "Test Rice Bowl", dish_name: "Test Rice Bowl, March 6", portion_g: 210 });
  // Checking a bowl writes nothing.
  expect(fixture.catalog.foods.has(made.output_food_id)).toBe(false);
  await fixture.recipes.createBowl(fixture.home, made);
  const read = await fixture.recipes.getRecipe(fixture.home, { id: made.recipe_id });
  expect(read.recipe).toMatchObject({ from_template_id: view.template.id, no_cooking: true });
  // In the template's order; a part without instructions says what goes in.
  expect(read.steps.map((step): string => step.text)).toEqual(["Test Tofu", "Cook the rice.", "Test Soy Sauce"]);
  expect(read.ingredients.filter(isUsable).map((line) => [line.food_id, toNumber(line.amount)])).toEqual([[foods.tofu, 240], [foods.rice, 160], [foods.soy, 20]]);
  expect(read.finished).toMatchObject({ weight_g: 420_000, estimated: false });
  const dish = fixture.catalog.foods.get(made.output_food_id);
  expect(dish).toMatchObject({ food: { name: "Test Rice Bowl, March 6" }, product: { prepared: true, listed: false } });
});

test("making a bowl again changes nothing, and another recipe under its ID is refused", async () => {
  const fixture = newFixture();
  const { plan } = await bowl(fixture);
  const made = await plan();
  const before = await fixture.recipes.getRecipe(fixture.home, { id: made.recipe_id });
  fixture.advance(1000);
  await fixture.recipes.createBowl(fixture.home, made);
  expect(await fixture.recipes.getRecipe(fixture.home, { id: made.recipe_id })).toEqual(before);
  expect(await refusal(() => fixture.recipes.createBowl(fixture.home, { ...made, output_food_id: newId(FoodId) }))).toEqual({ code: "id_in_use", id: made.recipe_id });
  expect(await refusal(() => fixture.recipes.createBowl(fixture.home, { ...made, recipe_id: newId(RecipeId) }))).toEqual({ code: "id_in_use", id: made.output_food_id });
});

test("E12: a part of 1 to 2 takes what the house has, and never less than 1", async () => {
  const fixture = newFixture();
  const { catalog, stock, recipes, home } = fixture;
  const [kale, peas] = [catalog.product("Test Kale"), catalog.product("Test Peas")];
  const [template, greens] = [newId(RecipeTemplateId), newId(RecipeTemplatePartId)];
  const view = await recipes.createTemplate(home, {
    id: template,
    name: "Test Bowl",
    type: "main",
    parts: [group([[kale, 80], [peas, 80]], { id: greens, max_count: 2 })],
  });
  const missing = async () => (await recipes.cookableNow(home))?.templates[0]?.missing;
  const picks = async () => (await recipes.fillTemplate(home, { template_id: template, on, people: 1, before: [] })).parts[0]?.picks;
  const prepare = (food_ids: FoodId[]) => recipes.prepareBowl(home, { recipe_id: newId(RecipeId), output_food_id: newId(FoodId), template_id: template, template_updated_at: view.template.updated_at, date: on, people: 1, parts: [{ part_id: greens, food_ids }] });

  // None in the house: one part is missing, once, and it takes one food to buy.
  expect(await missing()).toEqual([greens]);
  expect(await picks()).toHaveLength(1);
  stock.put(peas, 80);
  expect(await missing()).toEqual([]);
  expect(await picks()).toEqual([peas]);
  expect((await prepare([peas])).ingredients).toHaveLength(1);
  expect((await prepare([peas, kale])).ingredients).toHaveLength(2);
  expect(await refusal(() => prepare([]))).toEqual({ code: "invalid_input", field: "parts.0.food_ids", reason: "wrong_count" });
  stock.put(kale, 80);
  expect((await picks())?.toSorted()).toEqual([kale, peas].toSorted());
});

test("what can't be a bowl is refused", async () => {
  const fixture = newFixture();
  const { foods, parts, view, input } = await bowl(fixture);
  const { recipes, home } = fixture;
  const refused = (rows: PrepareBowlInput["parts"]) => refusal(() => recipes.prepareBowl(home, input({ parts: rows })));
  const [protein, rice] = [{ part_id: parts.protein, food_ids: [foods.salmon] }, { part_id: parts.rice, food_ids: [foods.rice] }];
  const field = (index: number, reason: string) => ({ code: "invalid_input" as const, field: `parts.${String(index)}.food_ids`, reason });
  expect(await refused([protein, { ...rice, food_ids: [foods.tofu] }])).toEqual(field(1, "not_allowed"));
  expect(await refused([{ ...protein, food_ids: [foods.salmon, foods.tofu] }, rice])).toEqual(field(0, "wrong_count"));
  expect(await refused([protein, { ...rice, food_ids: [] }])).toEqual(field(1, "wrong_count"));
  expect(await refused([protein, rice, { part_id: newId(RecipeTemplatePartId), food_ids: [] }])).toEqual(field(2, "unknown_part"));
  expect(await refused([protein, rice, rice])).toEqual(field(2, "unknown_part"));

  fixture.advance(1000);
  const changed = await recipes.updateTemplate(home, { id: view.template.id, expected_updated_at: view.template.updated_at, name: "Test Other Bowl", type: "main", parts: [group([[foods.soy, 10]], { id: parts.soy, min_count: 0 })] });
  expect(await refused([protein, rice])).toEqual({ code: "template_changed_since_read", template_id: view.template.id, current_updated_at: changed.template.updated_at });
  // Every minimum 0 and everything left out: there is nothing to eat.
  expect(await refusal(() => recipes.prepareBowl(home, input({ template_updated_at: changed.template.updated_at, parts: [] })))).toEqual({ code: "invalid_input", field: "parts", reason: "empty" });
});

test("a bowl isn't among the recipes, and is changed or deleted only with its meal", async () => {
  const fixture = newFixture();
  const { recipes, home } = fixture;
  const { plan } = await bowl(fixture);
  const made = await plan();
  expect(await recipes.listRecipes(home)).toEqual([]);
  expect((await recipes.cookableNow(home))?.recipes).toEqual([]);
  const view = await recipes.getRecipe(home, { id: made.recipe_id });
  expect(await refusal(() => recipes.updateRecipe(home, inputOf(view)))).toEqual({ code: "recipe_of_meal", recipe_id: made.recipe_id });
  expect(await refusal(() => recipes.archiveRecipe(home, { id: made.recipe_id }))).toEqual({ code: "recipe_of_meal", recipe_id: made.recipe_id });

  await recipes.archiveMealRecipe(home, { id: made.recipe_id });
  await recipes.archiveMealRecipe(home, { id: made.recipe_id });
  expect((await recipes.getRecipe(home, { id: made.recipe_id })).recipe.archived_at).not.toBeNull();
  expect(fixture.catalog.foods.get(made.output_food_id)?.food.archived_at).not.toBeNull();
  const chili = await make(fixture, "Test Chili");
  expect(await refusal(() => recipes.archiveMealRecipe(home, { id: chili.recipe.id }))).toEqual({ code: "recipe_not_found", recipe_id: chili.recipe.id });
});

test("changing or deleting the template leaves a planned bowl as it is", async () => {
  const fixture = newFixture();
  const { recipes, home } = fixture;
  const { foods, parts, view, plan } = await bowl(fixture);
  const made = await plan();
  const before = await recipes.getRecipe(home, { id: made.recipe_id });
  fixture.advance(1000);
  await recipes.updateTemplate(home, { id: view.template.id, expected_updated_at: view.template.updated_at, name: "Test Renamed", type: "main", parts: [group([[foods.rice, 999]], { id: parts.rice })] });
  await recipes.archiveTemplate(home, { id: view.template.id });
  expect(await recipes.getRecipe(home, { id: made.recipe_id })).toEqual(before);
});

test("E12: a template was last cooked when a meal made from it was, unless that was undone", async () => {
  const fixture = newFixture();
  const { recipes, home } = fixture;
  const { view, plan } = await bowl(fixture);
  const last = async () => (await recipes.getTemplate(home, { id: view.template.id })).last_cooked_at;
  const cook = async () => {
    const made = await plan();
    const id = newId(CookId);
    const { cooked_at } = await recipes.recordCook(home, { id, recipe_id: made.recipe_id, made_g: 460, cooked_at: (await recipes.getRecipe(home, { id: made.recipe_id })).recipe.created_at });
    return { id, cooked_at };
  };
  expect(await last()).toBeNull();
  const first = await cook();
  fixture.advance(DAY);
  const second = await cook();
  expect(await last()).toBe(second.cooked_at);
  expect((await recipes.listTemplates(home))[0]?.last_cooked_at).toBe(second.cooked_at);
  await recipes.markCookUndone(home, { cook_id: second.id });
  expect(await last()).toBe(first.cooked_at);
});

test("E5a: a new dish is given the leftovers shelf life", async () => {
  const fixture = newFixture();
  const { plan } = await bowl(fixture);
  const made = await plan();
  expect(fixture.stock.leftovers).toContain(made.output_food_id);
});

test("each operation needs its permission", async () => {
  const fixture = newFixture();
  const { recipes } = fixture;
  const { view, input, plan } = await bowl(fixture);
  const made = await plan();
  const reader = contextFor(["recipes:read", "catalog:read", "stock:read"]);
  const denied = { code: "permission_denied" as const, permission: "recipes:write" as const };
  expect(await refusal(() => recipes.prepareBowl(reader, input()))).toEqual(denied);
  expect(await refusal(() => recipes.createBowl(reader, made))).toEqual(denied);
  expect(await refusal(() => recipes.archiveMealRecipe(reader, { id: made.recipe_id }))).toEqual(denied);
  expect(await refusal(() => recipes.fillTemplate(contextFor([]), { template_id: view.template.id, on, people: 1, before: [] }))).toEqual({ code: "permission_denied", permission: "recipes:read" });
});
