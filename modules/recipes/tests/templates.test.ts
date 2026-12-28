// E12: templates are saved whole; what is refused; repeated, stale and failed saves; foods deleted afterwards.
import { expect, test } from "bun:test";
import type { CreateTemplateInput, TemplatePartInput, TemplateView, UpdateTemplateInput } from "@gramstock/recipes-contract/inputs";
import type { RecipesStorage } from "@gramstock/recipes-contract/storage";
import { createMemoryStorage } from "@gramstock/recipes-memory/memory-storage";
import { FoodId, newId, RecipeTemplateId, RecipeTemplatePartId } from "@gramstock/shared/ids";
import { contextFor, make, newFixture, refusal } from "./support.ts";
import type { Fixture } from "./support.ts";

/** A bowl with a part of each kind: rice from a category, one egg, and up to two garnishes. */
async function bowl(fixture: Fixture) {
  const { catalog } = fixture;
  const [basmati, sushi, risotto] = [catalog.category("Test Basmati"), catalog.product("Test Sushi Rice"), catalog.product("Test Risotto Rice")];
  const foods = {
    rices: catalog.category("Test Rices", [basmati, sushi, risotto]),
    basmati,
    sushi,
    risotto,
    eggs: catalog.product("Test Eggs"),
    soy: catalog.product("Test Soy Sauce", "ml"),
    sauce: (await make(fixture, "Test Sauce")).recipe.output_food_id,
  };
  const rice = {
    kind: "category" as const,
    id: newId(RecipeTemplatePartId),
    category_id: foods.rices,
    min_count: 1,
    max_count: 1,
    amount_each: 80,
    instructions: " Cook the rice. ",
    choices: [{ food_id: foods.basmati }, { food_id: foods.sushi }],
  };
  const egg = { kind: "one_food" as const, id: newId(RecipeTemplatePartId), food_id: foods.eggs, amount_each: 60, min_count: 0 as const };
  const garnish = {
    kind: "several_foods" as const,
    id: newId(RecipeTemplatePartId),
    name: "Garnish",
    min_count: 0,
    max_count: 2,
    choices: [{ food_id: foods.soy, amount_each: 5 }, { food_id: foods.sauce, amount_each: 30 }],
  };
  const input: CreateTemplateInput & { id: RecipeTemplateId } = { id: newId(RecipeTemplateId), name: "Test Rice Bowl", parts: [rice, egg, garnish] };
  return { foods, rice, egg, garnish, input };
}

/** The input that saves this again, to change from. */
function saveOf(input: CreateTemplateInput, view: TemplateView): UpdateTemplateInput {
  return { ...input, expected_updated_at: view.template.updated_at };
}

test("a template of all three kinds is read back as it was sent, and changes nothing in the food list", async () => {
  const fixture = newFixture();
  const { foods, rice, egg, garnish, input } = await bowl(fixture);
  const before = fixture.catalog.saved;
  const view = await fixture.recipes.createTemplate(fixture.home, input);
  expect<string>(view.template.name).toBe("Test Rice Bowl");
  expect(view.parts).toMatchObject([
    { id: rice.id, position: 0, kind: "category", category_id: foods.rices, name: null, min_count: 1, max_count: 1, amount_each: 80, instructions: "Cook the rice." },
    { id: egg.id, position: 1, kind: "one_food", category_id: null, name: null, min_count: 0, max_count: 1, amount_each: 60, instructions: null },
    { id: garnish.id, position: 2, kind: "several_foods", category_id: null, name: "Garnish", min_count: 0, max_count: 2, amount_each: null, instructions: null },
  ]);
  const choices = view.parts.map((part) => new Map(part.choices.map((choice) => [choice.food_id, choice.amount_each === null ? null : Number(choice.amount_each)])));
  expect(choices).toEqual([
    new Map([[foods.basmati, null], [foods.sushi, null]]),
    new Map([[foods.eggs, null]]),
    new Map([[foods.soy, 5], [foods.sauce, 30]]),
  ]);
  expect(view.deleted_food_ids).toEqual([]);
  expect(await fixture.recipes.getTemplate(fixture.home, { id: input.id })).toEqual(view);
  expect(fixture.catalog.saved).toBe(before);
  // It isn't a recipe.
  expect((await fixture.recipes.listRecipes(fixture.home)).map((row) => String(row.recipe.name))).toEqual(["Test Sauce"]);
});

test("what can't be saved is refused, and nothing is made", async () => {
  const fixture = newFixture();
  const { foods, rice, egg, garnish, input } = await bowl(fixture);
  const removed = fixture.catalog.product("Test Removed");
  fixture.catalog.remove(removed);
  const unknown = newId(FoodId);
  const refused = (parts: TemplatePartInput[]) => refusal(() => fixture.recipes.createTemplate(fixture.home, { ...input, parts }));

  expect(await refused([])).toEqual({ code: "no_parts" });
  expect(await refusal(() => fixture.recipes.createTemplate(fixture.home, { ...input, name: " " }))).toMatchObject({ code: "invalid_input", field: "name" });
  expect(await refused([{ ...garnish, name: " " }])).toMatchObject({ code: "invalid_input", field: "parts.0.name" });

  expect(await refused([{ ...rice, min_count: -1 }])).toMatchObject({ code: "invalid_input", field: "parts.0.min_count" });
  expect(await refused([{ ...rice, max_count: 0 }])).toMatchObject({ code: "invalid_input", field: "parts.0.max_count" });
  expect(await refused([{ ...garnish, min_count: 2, max_count: 1 }])).toEqual({ code: "invalid_input", field: "parts.0.max_count", reason: "below_minimum" });
  expect(await refused([{ ...rice, min_count: 3, max_count: 3 }])).toEqual({ code: "too_few_choices", part_id: rice.id, min_count: 3, choices: 2 });
  // A minimum of 0 still needs something to pick from.
  expect(await refused([{ ...garnish, choices: [] }])).toEqual({ code: "too_few_choices", part_id: garnish.id, min_count: 0, choices: 0 });
  for (const amount_each of [0, -5, 2.5]) {
    expect(await refused([egg, { ...rice, amount_each }])).toMatchObject({ code: "invalid_input", field: "parts.1.amount_each" });
    expect(await refused([{ ...garnish, choices: [{ food_id: foods.soy, amount_each }] }])).toMatchObject({ code: "invalid_input", field: "parts.0.choices.0.amount_each" });
  }

  expect(await refused([{ ...rice, choices: [{ food_id: foods.sushi }, { food_id: foods.sushi }] }])).toEqual({ code: "food_twice_in_part", part_id: rice.id, food_id: foods.sushi });
  expect(await refused([rice, { ...egg, id: rice.id }])).toEqual({ code: "invalid_input", field: "parts.1.id", reason: "duplicate_id" });
  expect(await refused([{ ...egg, food_id: unknown }])).toEqual({ code: "food_not_found", food_id: unknown });
  expect(await refused([{ ...egg, food_id: removed }])).toEqual({ code: "food_archived", food_id: removed });
  expect(await refused([{ ...rice, category_id: unknown }])).toEqual({ code: "food_not_found", food_id: unknown });
  expect(await refused([{ ...rice, category_id: foods.sushi }])).toEqual({ code: "not_a_category", food_id: foods.sushi });

  expect(await fixture.recipes.listTemplates(fixture.home)).toEqual([]);
});

test("a field of another kind of part is refused, not dropped", async () => {
  const fixture = newFixture();
  const { foods, rice, egg, garnish, input } = await bowl(fixture);
  const wrong = [
    { ...rice, name: "Base" },
    { ...rice, choices: [{ food_id: foods.sushi, amount_each: 5 }] },
    { ...egg, max_count: 1 },
    { ...garnish, amount_each: 10 },
    { ...garnish, category_id: foods.rices },
  ];
  for (const part of wrong) {
    expect(await refusal(() => fixture.recipes.createTemplate(fixture.home, { ...input, parts: [part] }))).toMatchObject({ code: "invalid_input", reason: "unrecognized_keys" });
  }
});

test("the same food may be in two parts, and two templates may share a name", async () => {
  const fixture = newFixture();
  const { foods, garnish, input } = await bowl(fixture);
  const twice = { ...input, parts: [garnish, { kind: "one_food" as const, id: newId(RecipeTemplatePartId), food_id: foods.soy, amount_each: 15 }] };
  await fixture.recipes.createTemplate(fixture.home, twice);
  const other = { ...input, id: newId(RecipeTemplateId), parts: [{ ...garnish, id: newId(RecipeTemplatePartId) }] };
  await fixture.recipes.createTemplate(fixture.home, other);
  expect(await fixture.recipes.listTemplates(fixture.home)).toHaveLength(2);
});

test("the same create again changes nothing, and an ID in use is refused", async () => {
  const fixture = newFixture();
  const { rice, egg, garnish, input } = await bowl(fixture);
  const first = await fixture.recipes.createTemplate(fixture.home, input);
  fixture.advance(1000);
  // The order the foods are sent in means nothing.
  const again = { ...input, parts: [{ ...rice, choices: rice.choices.toReversed() }, egg, { ...garnish, choices: garnish.choices.toReversed() }] };
  expect(await fixture.recipes.createTemplate(fixture.home, input)).toEqual(first);
  expect(await fixture.recipes.createTemplate(fixture.home, again)).toEqual(first);
  expect(await refusal(() => fixture.recipes.createTemplate(fixture.home, { ...input, name: "Test Other" }))).toEqual({ code: "id_in_use", id: input.id });
  expect(await refusal(() => fixture.recipes.createTemplate(fixture.home, { ...input, id: newId(RecipeTemplateId), parts: [egg, rice] }))).toEqual({ code: "id_in_use", id: egg.id });
});

test("a save replaces the template and is checked against what was read", async () => {
  const fixture = newFixture();
  const { foods, rice, egg, garnish, input } = await bowl(fixture);
  const first = await fixture.recipes.createTemplate(fixture.home, input);
  fixture.advance(1000);
  const change = saveOf({ ...input, name: "Test Bowl", parts: [garnish, { ...rice, choices: [{ food_id: foods.sushi }, { food_id: foods.risotto }] }] }, first);
  const second = await fixture.recipes.updateTemplate(fixture.home, change);
  expect<string>(second.template.name).toBe("Test Bowl");
  expect(second.parts.map((part) => [part.id, part.position])).toEqual([[garnish.id, 0], [rice.id, 1]]);
  expect(second.template.created_at).toBe(first.template.created_at);
  expect(second.template.updated_at > first.template.updated_at).toBe(true);
  // What stays keeps the time it was made; what is new has the time of the save.
  expect(second.parts[1]?.created_at).toBe(first.template.created_at);
  expect(new Map(second.parts[1]?.choices.map((choice) => [choice.food_id, choice.created_at]))).toEqual(new Map([[foods.sushi, first.template.created_at], [foods.risotto, second.template.updated_at]]));

  // The same save again is a retry: nothing changes, though its version is now old.
  expect(await fixture.recipes.updateTemplate(fixture.home, change)).toEqual(second);
  // Another change based on the old version is refused.
  expect(await refusal(() => fixture.recipes.updateTemplate(fixture.home, saveOf({ ...input, parts: [egg] }, first)))).toEqual({
    code: "template_changed_since_read",
    template_id: input.id,
    current_updated_at: second.template.updated_at,
  });
  expect(await fixture.recipes.getTemplate(fixture.home, { id: input.id })).toEqual(second);
});

test("of two saves sent at once from the same version, one is refused", async () => {
  const fixture = newFixture();
  const { input } = await bowl(fixture);
  const first = await fixture.recipes.createTemplate(fixture.home, input);
  const save = (name: string) => fixture.recipes.updateTemplate(fixture.home, saveOf({ ...input, name }, first));
  const results = await Promise.allSettled([save("Test One"), save("Test Two")]);
  expect(results.map((result) => result.status).sort()).toEqual(["fulfilled", "rejected"]);
});

test("a deleted template leaves the list, can be read but not saved, and deleting again changes nothing", async () => {
  const fixture = newFixture();
  const { egg, input } = await bowl(fixture);
  await fixture.recipes.createTemplate(fixture.home, input);
  const other = await fixture.recipes.createTemplate(fixture.home, { id: newId(RecipeTemplateId), name: "Test Another Bowl", parts: [{ ...egg, id: newId(RecipeTemplatePartId) }] });
  expect((await fixture.recipes.listTemplates(fixture.home)).map((view) => String(view.template.name))).toEqual(["Test Another Bowl", "Test Rice Bowl"]);
  const deleted = await fixture.recipes.archiveTemplate(fixture.home, { id: input.id });
  expect(deleted.template.archived_at).not.toBeNull();
  expect(await fixture.recipes.listTemplates(fixture.home)).toEqual([other]);
  expect(await fixture.recipes.archiveTemplate(fixture.home, { id: input.id })).toEqual(deleted);
  expect(await fixture.recipes.getTemplate(fixture.home, { id: input.id })).toEqual(deleted);
  expect(await refusal(() => fixture.recipes.updateTemplate(fixture.home, saveOf(input, deleted)))).toEqual({ code: "template_archived", template_id: input.id });
  expect(await refusal(() => fixture.recipes.createTemplate(fixture.home, input))).toEqual({ code: "id_in_use", id: input.id });
  const missing = newId(RecipeTemplateId);
  expect(await refusal(() => fixture.recipes.getTemplate(fixture.home, { id: missing }))).toEqual({ code: "template_not_found", template_id: missing });
});

test("a food or category deleted afterwards is reported on read and blocks the next save until it is taken out", async () => {
  const fixture = newFixture();
  const { foods, rice, egg, input } = await bowl(fixture);
  const made = await fixture.recipes.createTemplate(fixture.home, input);
  fixture.catalog.remove(foods.eggs);
  fixture.catalog.remove(foods.rices);
  const read = await fixture.recipes.getTemplate(fixture.home, { id: input.id });
  expect(new Set(read.deleted_food_ids)).toEqual(new Set([foods.eggs, foods.rices]));
  expect((await fixture.recipes.listTemplates(fixture.home))[0]?.deleted_food_ids).toHaveLength(2);
  const save = (parts: TemplatePartInput[]) => fixture.recipes.updateTemplate(fixture.home, saveOf({ ...input, parts }, made));
  expect(await refusal(() => save([egg]))).toEqual({ code: "food_archived", food_id: foods.eggs });
  expect(await refusal(() => save([rice]))).toEqual({ code: "food_archived", food_id: foods.rices });
  const saved = await save([{ ...egg, food_id: foods.sushi }]);
  expect(saved.deleted_food_ids).toEqual([]);
});

test("a save that fails halfway leaves nothing behind", async () => {
  const inner = createMemoryStorage();
  let broken = false;
  const storage: RecipesStorage = {
    transaction: (work) =>
      inner.transaction((tx) => work({ ...tx, insertEvent: (row) => (broken ? Promise.reject(new Error("disk full")) : tx.insertEvent(row)) })),
  };
  const fixture = newFixture(storage);
  const { input } = await bowl(fixture);
  broken = true;
  // The event is the last thing written, after the template and its parts.
  await expect(fixture.recipes.createTemplate(fixture.home, input)).rejects.toThrow("disk full");
  expect(await fixture.recipes.listTemplates(fixture.home)).toEqual([]);
  expect(await inner.transaction((tx) => tx.listTemplateParts(null))).toEqual([]);
  broken = false;
  const made = await fixture.recipes.createTemplate(fixture.home, input);
  broken = true;
  await expect(fixture.recipes.updateTemplate(fixture.home, saveOf({ ...input, name: "Test Other" }, made))).rejects.toThrow("disk full");
  expect(await fixture.recipes.getTemplate(fixture.home, { id: input.id })).toEqual(made);
});

test("templates need the recipes permissions", async () => {
  const fixture = newFixture();
  const { input } = await bowl(fixture);
  const reader = contextFor(["recipes:read", "catalog:read"]);
  expect(await refusal(() => fixture.recipes.createTemplate(reader, input))).toEqual({ code: "permission_denied", permission: "recipes:write" });
  expect(await refusal(() => fixture.recipes.archiveTemplate(reader, { id: input.id }))).toEqual({ code: "permission_denied", permission: "recipes:write" });
  expect(await fixture.recipes.listTemplates(reader)).toEqual([]);
  expect(await refusal(() => fixture.recipes.listTemplates(contextFor(["catalog:read"])))).toEqual({ code: "permission_denied", permission: "recipes:read" });
});

test("creating, saving and deleting a template each publish one event, repeats none", async () => {
  const fixture = newFixture();
  const { input } = await bowl(fixture);
  const start = (await fixture.recipes.listEvents(fixture.home, {})).length;
  const published = async () => (await fixture.recipes.listEvents(fixture.home, {})).slice(start).map((event) => `${event.type} ${event.subject}`);
  const changed = `recipes.template.changed ${input.id}`;
  const twice = async (work: () => Promise<unknown>) => {
    await work();
    await work();
    fixture.advance(1);
  };
  await twice(() => fixture.recipes.createTemplate(fixture.home, input));
  expect(await published()).toEqual([changed]);
  const change = saveOf({ ...input, name: "Test Bowl" }, await fixture.recipes.getTemplate(fixture.home, { id: input.id }));
  await twice(() => fixture.recipes.updateTemplate(fixture.home, change));
  expect(await published()).toEqual([changed, changed]);
  await twice(() => fixture.recipes.archiveTemplate(fixture.home, { id: input.id }));
  expect(await published()).toEqual([changed, changed, changed]);
});
