// E12: templates are saved whole; what is refused; repeated, stale and failed saves; foods deleted afterwards.
import { expect, test } from "bun:test";
import type { CreateTemplateInput, TemplatePartInput, TemplateView, UpdateTemplateInput } from "@gramstock/recipes-contract/inputs";
import type { RecipesStorage } from "@gramstock/recipes-contract/storage";
import { createMemoryStorage } from "@gramstock/recipes-memory/memory-storage";
import { FoodId, newId, RecipeTemplateId, RecipeTemplatePartId } from "@gramstock/shared/ids";
import { contextFor, group, make, newFixture, refusal } from "./support.ts";
import type { Fixture } from "./support.ts";

/** A bowl of three parts: rice ticked in a category, one egg if there is one, and up to two garnishes. */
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
  const rice = group([], { name: "Rice", instructions: " Cook the rice. ", rows: [{ food_id: foods.rices, amount_each: 80, ticked: [foods.basmati, foods.sushi] }] });
  const egg = group([[foods.eggs, 60]], { name: "Eggs", min_count: 0 });
  const garnish = group([[foods.soy, 5], [foods.sauce, 30]], { name: "Garnish", min_count: 0, max_count: 2 });
  const input: CreateTemplateInput & { id: RecipeTemplateId } = { id: newId(RecipeTemplateId), name: "Test Rice Bowl", type: "main", parts: [rice, egg, garnish] };
  return { foods, rice, egg, garnish, input };
}

/** The input that saves this again, to change from. */
function saveOf(input: CreateTemplateInput, view: TemplateView): UpdateTemplateInput {
  return { ...input, expected_updated_at: view.template.updated_at };
}

test("a template is read back as it was sent, and changes nothing in the food list", async () => {
  const fixture = newFixture();
  const { foods, rice, egg, garnish, input } = await bowl(fixture);
  const before = fixture.catalog.saved;
  const view = await fixture.recipes.createTemplate(fixture.home, input);
  expect<string>(view.template.name).toBe("Test Rice Bowl");
  expect(view.parts).toMatchObject([
    { id: rice.id, position: 0, name: "Rice", min_count: 1, max_count: 1, instructions: "Cook the rice." },
    { id: egg.id, position: 1, name: "Eggs", min_count: 0, max_count: 1, instructions: null },
    { id: garnish.id, position: 2, name: "Garnish", min_count: 0, max_count: 2, instructions: null },
  ]);
  const rows = view.parts.map((part) => part.rows.map((row) => [row.food_id, row.position, Number(row.amount_each), new Set(row.ticked)]));
  expect(rows).toEqual([
    [[foods.rices, 0, 80, new Set([foods.basmati, foods.sushi])]],
    [[foods.eggs, 0, 60, new Set()]],
    [[foods.soy, 0, 5, new Set()], [foods.sauce, 1, 30, new Set()]],
  ]);
  expect([view.deleted_food_ids, view.moved_foods]).toEqual([[], []]);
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
  const rows = (...of: TemplatePartInput["rows"]) => ({ ...egg, rows: of });
  const ticked = (...ticks: FoodId[]) => ({ ...rice, rows: [{ food_id: foods.rices, amount_each: 80, ticked: ticks }] });

  expect(await refused([])).toEqual({ code: "no_parts" });
  expect(await refusal(() => fixture.recipes.createTemplate(fixture.home, { ...input, name: " " }))).toMatchObject({ code: "invalid_input", field: "name" });
  expect(await refused([{ ...garnish, name: " " }])).toMatchObject({ code: "invalid_input", field: "parts.0.name" });

  expect(await refused([{ ...rice, min_count: -1 }])).toMatchObject({ code: "invalid_input", field: "parts.0.min_count" });
  expect(await refused([{ ...rice, max_count: 0 }])).toMatchObject({ code: "invalid_input", field: "parts.0.max_count" });
  expect(await refused([{ ...garnish, min_count: 2, max_count: 1 }])).toEqual({ code: "invalid_input", field: "parts.0.max_count", reason: "below_minimum" });
  expect(await refused([{ ...rice, min_count: 3, max_count: 3 }])).toEqual({ code: "too_few_choices", part_id: rice.id, min_count: 3, choices: 2 });
  // Both can be left out: a minimum of 0 and no maximum.
  const { min_count: _min, max_count: _max, ...bare } = rice;
  const made = await fixture.recipes.createTemplate(fixture.home, { ...input, parts: [bare] });
  expect(made.parts).toMatchObject([{ min_count: 0, max_count: null }]);
  await fixture.recipes.archiveTemplate(fixture.home, { id: made.template.id });
  // A minimum of 0 still needs something to pick from.
  expect(await refused([{ ...garnish, rows: [] }])).toEqual({ code: "too_few_choices", part_id: garnish.id, min_count: 0, choices: 0 });
  for (const amount_each of [0, -5, 2.5]) {
    expect(await refused([egg, rows({ food_id: foods.soy, amount_each })])).toMatchObject({ code: "invalid_input", field: "parts.1.rows.0.amount_each" });
  }

  // No food twice: as two rows, as a row and a tick, or as a product inside a category that is allowed.
  expect(await refused([rows({ food_id: foods.eggs, amount_each: 1 }, { food_id: foods.eggs, amount_each: 2 })])).toEqual({ code: "food_twice_in_part", part_id: egg.id, food_id: foods.eggs });
  expect(await refused([{ ...rice, rows: [...rice.rows, { food_id: foods.sushi, amount_each: 80 }] }])).toEqual({ code: "food_twice_in_part", part_id: rice.id, food_id: foods.sushi });
  const shelf = fixture.catalog.category("Test Shelf", [foods.eggs]);
  expect(await refused([rows({ food_id: shelf, amount_each: 1 }, { food_id: foods.eggs, amount_each: 1 })])).toEqual({ code: "food_twice_in_part", part_id: egg.id, food_id: foods.eggs });
  expect(await refused([rice, { ...egg, id: rice.id }])).toEqual({ code: "invalid_input", field: "parts.1.id", reason: "duplicate_id" });
  expect(await refused([rows({ food_id: unknown, amount_each: 1 })])).toEqual({ code: "food_not_found", food_id: unknown });
  expect(await refused([rows({ food_id: removed, amount_each: 1 })])).toEqual({ code: "food_archived", food_id: removed });

  // Ticks are of a category, inside it, and one with categories inside has at least one.
  expect(await refused([rows({ food_id: foods.soy, amount_each: 1, ticked: [foods.eggs] })])).toEqual({ code: "not_a_category", food_id: foods.soy });
  expect(await refused([ticked(foods.eggs)])).toEqual({ code: "not_in_category", part_id: rice.id, food_id: foods.eggs, category_id: foods.rices });
  expect(await refused([ticked()])).toEqual({ code: "nothing_ticked", part_id: rice.id, category_id: foods.rices });

  expect(await fixture.recipes.listTemplates(fixture.home)).toEqual([]);
});

test("a category of products has no ticks, and is any of them", async () => {
  const fixture = newFixture();
  const { catalog, recipes, home } = fixture;
  const tofu = catalog.category("Test Tofu", [catalog.product("Test Firm Tofu")]);
  const view = await recipes.createTemplate(home, { id: newId(RecipeTemplateId), name: "Test Bowl", type: "main", parts: [group([[tofu, 130]])] });
  expect(view.parts[0]?.rows).toMatchObject([{ food_id: tofu, ticked: [] }]);
});

test("a ticked food moved out of its category is said on reading, and blocks the next save", async () => {
  const fixture = newFixture();
  const { foods, input } = await bowl(fixture);
  const made = await fixture.recipes.createTemplate(fixture.home, input);
  fixture.catalog.unlink(foods.rices, foods.sushi);
  const read = await fixture.recipes.getTemplate(fixture.home, { id: input.id });
  expect(read.moved_foods.map((moved) => [String(moved.part_id), String(moved.food_id)])).toEqual([[String(input.parts[0]?.id), String(foods.sushi)]]);
  expect(read.parts[0]?.rows[0]?.ticked.some((food) => food === foods.sushi)).toBe(true);
  expect(await refusal(() => fixture.recipes.updateTemplate(fixture.home, saveOf({ ...input, name: "Test Other" }, made)))).toMatchObject({ code: "not_in_category", food_id: foods.sushi });
});

test("the same food may be in two parts, and two templates may share a name", async () => {
  const fixture = newFixture();
  const { foods, garnish, input } = await bowl(fixture);
  const twice = { ...input, parts: [garnish, group([[foods.soy, 15]])] };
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
  // The order the ticks are sent in means nothing.
  const again = { ...input, parts: [{ ...rice, rows: rice.rows.map((row) => ({ ...row, ticked: row.ticked?.toReversed() })) }, egg, garnish] };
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
  const change = saveOf({ ...input, name: "Test Bowl", type: "main", parts: [garnish, { ...rice, rows: [{ food_id: foods.rices, amount_each: 80, ticked: [foods.sushi, foods.risotto] }] }] }, first);
  const second = await fixture.recipes.updateTemplate(fixture.home, change);
  expect<string>(second.template.name).toBe("Test Bowl");
  expect(second.parts.map((part) => [part.id, part.position])).toEqual([[garnish.id, 0], [rice.id, 1]]);
  expect(second.template.created_at).toBe(first.template.created_at);
  expect(second.template.updated_at > first.template.updated_at).toBe(true);
  // What stays keeps the time it was made; what is new has the time of the save.
  expect(second.parts[1]?.created_at).toBe(first.template.created_at);
  expect(second.parts[1]?.rows[0]?.created_at).toBe(first.template.created_at);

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
  const other = await fixture.recipes.createTemplate(fixture.home, { id: newId(RecipeTemplateId), name: "Test Another Bowl", type: "main", parts: [{ ...egg, id: newId(RecipeTemplatePartId) }] });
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
  const sushi = { ...egg, rows: [{ food_id: foods.sushi, amount_each: 60 }] };
  const save = (parts: TemplatePartInput[]) => fixture.recipes.updateTemplate(fixture.home, saveOf({ ...input, parts }, made));
  expect(await refusal(() => save([egg]))).toEqual({ code: "food_archived", food_id: foods.eggs });
  expect(await refusal(() => save([rice]))).toEqual({ code: "food_archived", food_id: foods.rices });
  const saved = await save([sushi]);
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
