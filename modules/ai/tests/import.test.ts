// K7: reading a recipe with AI, on a made-up provider: what is sent, what is checked, and what fills in the form.
import { expect, test } from "bun:test";
import { contextFor, newFixture, refusal } from "./support.ts";

const line = (changes: Record<string, unknown> = {}) => ({
  step: 1,
  original: "1 cup Test flour",
  original_amount: 1,
  original_unit: "cup",
  amount: 120,
  category: 1,
  new_category: null,
  note: null,
  optional: false,
  ...changes,
});

const recipe = (ingredients: unknown[] = [line()], changes: Record<string, unknown> = {}) => ({
  name: "Test Bread",
  type: "main",
  no_cooking: false,
  finished_weight_g: null,
  steps: [{ text: "Bake at 180 °C.", original: "Bake at 350°F." }, { text: "Wait.", original: "Wait." }],
  ingredients,
  ...changes,
});

async function ready() {
  const fixture = newFixture();
  await fixture.turnOn();
  const flour = fixture.category("Test Flour");
  return { ...fixture, flour };
}

test("only the text and the categories' names and measures are sent, through ports that can't write", async () => {
  const fixture = await ready();
  fixture.category("Test Oil", "ml");
  fixture.product("Test Brand flour");
  fixture.answers(recipe());
  const read: unknown = await fixture.ai.importRecipe(fixture.home, { text: "Test text" });
  expect(fixture.sent).toEqual([{ source: { kind: "text", text: "Test text" }, categories: [{ name: "Test Flour", measure: "g" }, { name: "Test Oil", measure: "ml" }] }]);
  expect(fixture.seen.every((context) => context.permissions.every((permission) => permission.endsWith(":read")))).toBe(true);
  expect(read).toEqual({
    name: "Test Bread",
    type: "main",
    no_cooking: false,
    finished_weight_g: null,
    // A step that wasn't changed has no original.
    steps: [{ text: "Bake at 180 °C.", original: "Bake at 350°F." }, { text: "Wait.", original: null }],
    ingredients: [{ step: 0, food: { kind: "existing", food_id: fixture.flour }, amount: 120, original: "1 cup Test flour", original_amount: 1, original_unit: "cup", note: null, optional: false }],
  });
  expect(fixture.logged).toEqual([{ outcome: "answered", milliseconds: 0, usage: { input_tokens: 10, output_tokens: 5 } }]);
});

test("a new category is a last resort: the name is looked up among all foods first", async () => {
  const fixture = await ready();
  const product = fixture.product("Test Vanilla");
  const oil = fixture.product("Test Essence", "ml");
  const fresh = (name: string, unit: "g" | "ml", changes: Record<string, unknown> = {}) => line({ category: null, new_category: { name, unit }, ...changes });
  fixture.answers(recipe([fresh("Test vanilla", "g"), fresh("Test essence", "g"), fresh("Test Nutmeg", "g"), fresh("test nutmeg", "ml", { step: 2 })]));
  const { ingredients } = await fixture.ai.importRecipe(fixture.home, { text: "Test text" });
  const filled: unknown = ingredients.map(({ food, amount }) => [food, amount]);
  expect(filled).toEqual([
    [{ kind: "existing", food_id: product }, 120],
    // Measured in the other unit than the amount was worked out in.
    [{ kind: "existing", food_id: oil }, null],
    [{ kind: "new", name: "Test Nutmeg", measure: "g" }, 120],
    // One new category, in the unit its first line gave.
    [{ kind: "new", name: "Test Nutmeg", measure: "g" }, null],
  ]);
});

test.each<[string, unknown]>([
  ["a step that doesn't exist", recipe([line({ step: 3 })])],
  ["a category that doesn't exist", recipe([line({ category: 2 })])],
  ["no category and no new one", recipe([line({ category: null })])],
  ["an amount of 0", recipe([line({ amount: 0 })])],
  ["an amount that rounds to 0", recipe([line({ amount: 0.0001 })])],
  ["a unit without a number", recipe([line({ original_amount: null })])],
  ["a note that doesn't fit", recipe([line({ note: "x".repeat(201) })])],
  ["a step that doesn't fit", recipe([line()], { steps: [{ text: "x".repeat(4001), original: "" }] })],
  ["something else", { colour: "blue" }],
])("an answer with %s isn't used at all", async (_, answer) => {
  const fixture = await ready();
  fixture.answers(answer);
  expect(await refusal(() => fixture.ai.importRecipe(fixture.home, { text: "Test text" }))).toEqual({ code: "ai_answer_invalid" });
  expect(fixture.logged.map((call) => call.outcome)).toEqual(["ai_answer_invalid"]);
});

test.each<[string, unknown]>([
  ["nothing", null],
  ["no ingredients", recipe([])],
  ["no steps", recipe([line()], { steps: [] })],
])("%s found is no recipe", async (_, answer) => {
  const fixture = await ready();
  fixture.answers(answer);
  expect(await refusal(() => fixture.ai.importRecipe(fixture.home, { text: "Test text" }))).toEqual({ code: "ai_no_recipe" });
});

test("it is refused with AI off, without a provider, without the permissions and with an empty text, and sends nothing", async () => {
  const off = newFixture();
  expect(await refusal(() => off.ai.importRecipe(off.home, { text: "Test" }))).toEqual({ code: "ai_off" });
  const none = newFixture({ provider: false });
  await none.turnOn();
  expect(await refusal(() => none.ai.importRecipe(none.home, { text: "Test" }))).toEqual({ code: "ai_not_set_up" });
  const fixture = await ready();
  expect(await refusal(() => fixture.ai.importRecipe(contextFor(["catalog:read"]), { text: "Test" }))).toEqual({ code: "permission_denied", permission: "ai:read" });
  expect(await refusal(() => fixture.ai.importRecipe(fixture.home, { text: " \n " }))).toMatchObject({ code: "invalid_input" });
  expect(await refusal(() => fixture.ai.importRecipe(fixture.home, { url: "not a link" }))).toMatchObject({ code: "invalid_input" });
  expect([...off.sent, ...none.sent, ...fixture.sent]).toEqual([]);
});

test.each([
  ["not_set_up", "ai_not_set_up"],
  ["unreachable", "ai_unreachable"],
  ["rate_limited", "ai_rate_limited"],
  ["declined", "ai_declined"],
  ["answer_invalid", "ai_answer_invalid"],
  ["page_unreadable", "ai_page_unreadable"],
] as const)("a provider that fails with %s is %s", async (failure, code) => {
  const fixture = await ready();
  fixture.fails(failure);
  expect(await refusal(() => fixture.ai.importRecipe(fixture.home, { text: "Test text" }))).toEqual({ code });
  expect(fixture.logged).toEqual([{ outcome: code, milliseconds: 0, usage: null }]);
});

test("a link is handed to the provider as it is, and isn't logged", async () => {
  const fixture = await ready();
  fixture.answers(recipe());
  await fixture.ai.importRecipe(fixture.home, { url: " https://www.example.com/recipes/test-bread " });
  expect(fixture.sent[0]?.source).toEqual({ kind: "link", url: "https://www.example.com/recipes/test-bread" });
  expect(JSON.stringify(fixture.logged)).not.toContain("example.com");
});
