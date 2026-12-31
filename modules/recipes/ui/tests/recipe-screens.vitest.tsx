// The recipe screens in a DOM, against a small in-memory stand-in for the APIs: what they show, what they check before sending,
// and the writes a save makes, in order.
import { createORPCClient, ORPCError, type ClientContext, type ClientLink } from "@orpc/client";
import type { ContractRouterClient } from "@orpc/contract";
import { createTanstackQueryUtils } from "@orpc/tanstack-query";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { catalogContract } from "@gramstock/catalog-contract/routes";
import { recipesContract } from "@gramstock/recipes-contract/routes";
import { LocalDate } from "@gramstock/shared/dates";
import { MealSlotId, PersonId, PlanEntryId, RecipeId } from "@gramstock/shared/ids";
import { RecipesApiProvider, type RecipesApi } from "../src/api.tsx";
import { LogMeal } from "../src/log-meal.tsx";
import type { LogMealPlan, LogMealProps } from "../src/log-parts.tsx";
import { ConvertPage } from "../src/convert.tsx";
import { CookMode } from "../src/cook-mode.tsx";
import { RecipeEditor } from "../src/recipe-editor.tsx";
import { RecipeList } from "../src/recipe-list.tsx";
import { RecipePage } from "../src/recipe-page.tsx";

afterEach(() => {
  cleanup();
  window.sessionStorage.clear();
  vi.unstubAllGlobals();
});

/** Stands in for the food form a shell shows in the panel. */
const foodPanel = (id: string) => <p>{`Food ${id}`}</p>;

const uuid = (number: number) => `01900000-0000-7000-8000-${String(number).padStart(12, "0")}`;
const ONIONS = uuid(1);
const BEANS = uuid(2);
const SAUCE_DISH = uuid(3);
const CHILI_DISH = uuid(4);
const GONE = uuid(5);
const CHILI = uuid(10);
const SAUCE = uuid(11);
const VERSION = "2026-12-21T09:00:00.000Z";

interface Call {
  readonly path: string;
  readonly input: Record<string, unknown>;
}

function food(id: string, name: string, options: { dish?: boolean; archived?: boolean } = {}) {
  return {
    kind: "product",
    food: { id, name, measure: "g", archived_at: options.archived === true ? VERSION : null, created_at: VERSION, updated_at: VERSION },
    product: { food_id: id, brand: null, package_size: null, loose: true, prepared: options.dish === true, listed: true, created_at: VERSION, updated_at: VERSION },
  };
}
const FOODS = [food(ONIONS, "Test Onions"), food(BEANS, "Test Beans"), food(SAUCE_DISH, "Test Sauce", { dish: true }), food(CHILI_DISH, "Test Chili", { dish: true }), food(GONE, "Test Gone", { archived: true })];

function recipe(id: string, dish: string, name: string) {
  return { id, output_food_id: dish, from_template_id: null, of_meal: false, name, type: id === CHILI ? "main" : "ingredient", no_cooking: false, finished_weight_g: null, finished_weight_set_at: null, archived_at: null, created_at: VERSION, updated_at: VERSION };
}
const step = (id: number, position: number, text: string) => ({ id: uuid(id), recipe_id: CHILI, position, text, timers: [], created_at: VERSION, updated_at: VERSION });
const line = (id: number, stepId: number, position: number, foodId: string, amount: number) => ({ id: uuid(id), recipe_id: CHILI, step_id: uuid(stepId), position, food_id: foodId, amount, optional: false, note: null, original_text: null, original_amount: null, original_unit: null, created_at: VERSION, updated_at: VERSION });

/** The stock of the chili: onions short and partly frozen, the sauce short but makeable but for its beans. */
const CHECK = {
  recipe_id: CHILI,
  lines: [
    { status: "stocked", ingredient_id: uuid(30), in_stock: 150, frozen: 100, need: 200, have: 150, made_from: null },
    { status: "stocked", ingredient_id: uuid(31), in_stock: 50, frozen: 0, need: 300, have: 50, made_from: { missing: [BEANS] } },
  ],
  missing: [ONIONS, BEANS],
};
const COOKABLE = [
  { recipe_id: CHILI, missing: [ONIONS, BEANS, GONE] },
  { recipe_id: SAUCE, missing: [] },
];

/** A template of two parts: beans, called after the food, and a garnish of onions or a deleted food. */
const PART = { template_id: uuid(50), min_count: 1, max_count: 1, instructions: null, created_at: VERSION, updated_at: VERSION };
const row = (part: string, position: number, foodId: string, amount: number) => ({ part_id: part, food_id: foodId, position, amount_each: amount, ticked: [], created_at: VERSION, updated_at: VERSION });
const BOWL_PARTS = [
  { ...PART, id: uuid(51), position: 0, name: null, rows: [row(uuid(51), 0, BEANS, 60)] },
  { ...PART, id: uuid(52), position: 1, name: "Garnish", rows: [row(uuid(52), 0, ONIONS, 5), row(uuid(52), 1, GONE, 5)] },
];

/** Cooking the chili: a sealed bag of onions, 300 g of which 200 go, no beans, and a dish that freezes for 90 days. */
const PACKAGE = { id: uuid(40), product_id: ONIONS, size: 300, remaining: 300, opened_at: null, frozen: false, frozen_at: null, thawed_at: null, date: "2026-06-01", date_origin: "printed", added_via: "manual", cook_id: null, removed_at: null, removed_as: null, created_at: VERSION, updated_at: VERSION };
const PLAN = {
  recipe_id: CHILI,
  target_g: 500,
  finished: { weight_g: 500, estimated: true },
  stock: {
    packages: [{ package: PACKAGE, date_type: "best_before", past: null, optional: false, amount: 200, for_food: null, for_dish: null }],
    nothing: [{ food_id: BEANS, for_dish: SAUCE_DISH }],
    shortfalls: [{ food_id: BEANS, amount: 100 }],
    leftovers: { not_stocked: false, date_type: "best_before", sealed_days: 3, frozen_days: 90, usually_frozen: false, today: "2026-03-01", date_order: "dmy" },
  },
  rows: [
    { food_id: ONIONS, amount: 200, optional_amount: 0, fill: { food_id: ONIONS, amount: 200 }, choices: [{ food_id: ONIONS, amount: 200 }] },
    { food_id: SAUCE_DISH, amount: 300, optional_amount: 0, fill: null, choices: [{ food_id: SAUCE_DISH, amount: 300 }, { food_id: BEANS, amount: 300 }] },
  ],
  held: [{ food_id: ONIONS, amount: 300, packages: 1 }],
};

/** The same, with only an overdue bag of onions; once that is declined the onions are short. */
function oldPlan(without: unknown, optional: boolean) {
  const declined = Array.isArray(without) && without.includes(PACKAGE.id);
  const [entry] = PLAN.stock.packages;
  return {
    ...PLAN,
    stock: {
      ...PLAN.stock,
      packages: declined ? [] : [{ ...entry, package: { ...PACKAGE, date: "2026-02-28" }, past: "overdue", optional }],
      nothing: [],
      shortfalls: declined ? [{ food_id: ONIONS, amount: 200 }] : [],
    },
  };
}

function fakeHost(options: { ingredient?: string; refuse?: string; open?: "sauce"; stock?: boolean; old?: "relied on" | "optional"; templates?: boolean; bowl?: string[] | null; cooked?: string; ofMeal?: boolean; pasted?: boolean; twice?: boolean; unverified?: boolean; unconverted?: boolean; timers?: { name: string; seconds: number }[] } = {}) {
  const calls: Call[] = [];
  const chili = {
    recipe: { ...recipe(CHILI, CHILI_DISH, "Test Chili"), from_template_id: options.ofMeal === true ? uuid(50) : null },
    steps: [{ ...step(20, 0, "Fry the onions."), timers: options.timers ?? [] }, step(21, 1, "Simmer.")],
    ingredients: [{ ...line(30, 20, 0, options.ingredient ?? ONIONS, 200), original_text: options.pasted === true ? "2 test onions" : null }, line(31, 21, 0, SAUCE_DISH, 300), ...(options.twice === true ? [{ ...line(32, 21, 1, ONIONS, 5), optional: true }] : [])],
    finished: { weight_g: 500, estimated: true },
    loop: null,
    last_cook: null,
    stated: [],
  };
  // K7: an AI recipe's first line came from a cup of onions.
  if (options.unverified === true) {
    Object.assign(chili.recipe, { unverified: true });
    Object.assign(chili.ingredients[0] ?? {}, { original_text: "1 cup test onions", original_amount: 1, original_unit: "cup" });
  }
  // E9a: a pasted line that no food or amount was found for.
  if (options.unconverted === true) {
    Object.assign(chili.recipe, { unconverted: true });
    Object.assign(chili.ingredients[0] ?? {}, { original_text: "a handful of something", food_id: null, amount: null });
  }
  const link: ClientLink<ClientContext> = {
    call: (path, input) => {
      const name = path.join(".");
      const body: Record<string, unknown> = typeof input === "object" && input !== null ? Object.fromEntries(Object.entries(input)) : {};
      calls.push({ path: name, input: body });
      if (options.refuse === name) {
        return Promise.reject(new ORPCError("CONFLICT", { defined: true, status: 409, data: { code: "changed_since_read", recipe_id: CHILI, current_updated_at: VERSION } }));
      }
      switch (name) {
        case "listFoods":
          return Promise.resolve(FOODS.filter((view) => view.food.archived_at === null));
        case "getFoods": {
          const ids = Array.isArray(body["ids"]) ? body["ids"] : [];
          return Promise.resolve(FOODS.filter((view) => ids.includes(view.food.id)));
        }
        case "getRecipe":
          return Promise.resolve(structuredClone(options.open === "sauce" ? { ...chili, recipe: recipe(SAUCE, SAUCE_DISH, "Test Sauce"), steps: [], ingredients: [] } : chili));
        case "listTemplates":
          return Promise.resolve(options.templates === true ? [{ template: { id: uuid(50), name: "Test Bowl", type: null, archived_at: null, created_at: VERSION, updated_at: VERSION }, parts: BOWL_PARTS, deleted_food_ids: [], moved_foods: [], last_cooked_at: options.cooked ?? null }] : []);
        case "getTemplate":
          return Promise.resolve({ template: { id: uuid(50), name: "Test Bowl", type: null, archived_at: null, created_at: VERSION, updated_at: VERSION }, parts: BOWL_PARTS, deleted_food_ids: [], moved_foods: [], last_cooked_at: null });
        case "templateMeal":
          return Promise.resolve({
            groups: [
              { part_id: uuid(51), fill: BEANS, choices: [{ food_id: BEANS, amount_each: 60, in_stock: 400 }] },
              { part_id: uuid(52), fill: null, choices: [{ food_id: ONIONS, amount_each: 5, in_stock: 300 }, { food_id: SAUCE_DISH, amount_each: 5, in_stock: 0 }] },
            ],
          });
        case "listRecipes":
          return Promise.resolve([
            { recipe: chili.recipe, finished: chili.finished, loop: null, food_ids: [ONIONS, SAUCE_DISH], last_cook: null },
            { recipe: { ...recipe(SAUCE, SAUCE_DISH, "Test Sauce"), finished_weight_g: 1500 }, finished: { weight_g: 1500, estimated: false }, loop: null, food_ids: [BEANS], last_cook: null },
          ]);
        case "densities":
          return Promise.resolve([{ kind: "own", food_id: ONIONS, density: 0.95 }]);
        case "planCook":
          return Promise.resolve(options.old === undefined ? structuredClone(PLAN) : oldPlan(body["without"], options.old === "optional"));
        case "planMeal":
          return Promise.resolve({ target_g: null, finished: { weight_g: null, estimated: false }, rows: [], held: PLAN.held, stock: { packages: [], nothing: [], shortfalls: [], leftovers: { ...PLAN.stock.leftovers, sealed_days: null, frozen_days: null } } });
        case "logMeal":
          return options.refuse === "meal" ? Promise.reject(new ORPCError("UNPROCESSABLE_CONTENT", { defined: true, status: 422, data: { code: "eaten_more_than_made" } })) : Promise.resolve({ id: body["id"], recipe_id: body["recipe_id"], cooked_at: VERSION, person_id: null, batch_g: body["made_g"], undone_at: null, created_at: VERSION, updated_at: VERSION });
        case "cookRecipe":
          return Promise.resolve({ id: body["id"], recipe_id: CHILI, cooked_at: VERSION, person_id: null, batch_g: body["made_g"], undone_at: null, created_at: VERSION, updated_at: VERSION });
        case "cookableNow":
          return Promise.resolve(options.stock === true ? { recipes: COOKABLE, templates: [{ template_id: uuid(50), missing: options.bowl === undefined ? [uuid(51), uuid(52)] : options.bowl }] } : null);
        case "checkStock":
          return Promise.resolve(options.stock === true ? CHECK : null);
        case "scaleRecipe":
          return Promise.resolve({ recipe_id: CHILI, target_g: body["target_g"], ingredients: chili.ingredients.map((row) => ({ ...row, amount: (row.amount * Number(body["target_g"])) / 500 })) });
        default:
          return Promise.resolve(name === "personSettings" ? { product_name_format: "{name}", updated_at: null } : chili);
      }
    },
  };
  const api: RecipesApi = {
    recipes: createTanstackQueryUtils(createORPCClient<ContractRouterClient<typeof recipesContract>>(link)),
    catalog: createTanstackQueryUtils(createORPCClient<ContractRouterClient<typeof catalogContract>>(link)),
  };
  const writes = () => calls.filter((call) => ["createFood", "createRecipe", "updateRecipe", "archiveRecipe", "convertRecipe", "updateFood"].includes(call.path));
  return { api, calls, writes };
}

function show(api: RecipesApi, screenOf: ReactNode) {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RecipesApiProvider api={api}>{screenOf}</RecipesApiProvider>
    </QueryClientProvider>,
  );
}

const editor = (recipeId?: string, saved: string[] = []) => <RecipeEditor locale="en" recipeId={recipeId} onSaved={(id) => { saved.push(id); }} onDeleted={() => { saved.push("deleted"); }} />;

test("the list shows no finished weight, and searches by recipe or ingredient", async () => {
  const user = userEvent.setup();
  show(fakeHost().api, <RecipeList locale="en" />);
  expect(await screen.findByRole("link", { name: "Test Chili" })).toBeTruthy();
  expect(screen.queryByRole("columnheader", { name: "Finished weight" })).toBeNull();
  expect(screen.getByRole("row", { name: /Test Sauce.*Never$/u }).textContent).not.toContain("1,500 g");

  await user.type(screen.getByRole("searchbox"), "beans");
  await waitFor(() => { expect(screen.queryByRole("link", { name: "Test Chili" })).toBeNull(); });
  expect(screen.getByRole("link", { name: "Test Sauce" })).toBeTruthy();

  await user.type(screen.getByRole("searchbox"), "zz");
  expect(screen.getByText("No recipe matches")).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Clear search" }));
  expect(screen.getByRole("link", { name: "Test Chili" })).toBeTruthy();
});

test("E8: with stock the list says what is missing and filters to what is cookable now", async () => {
  const user = userEvent.setup();
  show(fakeHost({ stock: true }).api, <RecipeList locale="en" />);
  expect(await screen.findByRole("row", { name: /Test Chili.*Missing 3: Test Onions, Test Beans and 1 more/u })).toBeTruthy();
  expect(screen.getByRole("row", { name: /Test Sauce.*Cookable now/u })).toBeTruthy();
  await user.click(screen.getByRole("button", { name: /^Cookable now ?1$/u }));
  expect(screen.queryByRole("link", { name: "Test Chili" })).toBeNull();
  // Everything listed can be cooked, so the Stock column goes, and comes back with "All".
  expect(screen.queryByRole("columnheader", { name: "Stock" })).toBeNull();
  expect(within(screen.getByRole("row", { name: /Test Sauce/u })).queryByText("Cookable now")).toBeNull();
  await user.click(screen.getByRole("button", { name: /^All ?2$/u }));
  expect(screen.getByRole("link", { name: "Test Chili" })).toBeTruthy();
  expect(screen.getByRole("columnheader", { name: "Stock" })).toBeTruthy();
});

test("E1, E8: the list shows each type and filters by it, counted within the other filter", async () => {
  const user = userEvent.setup();
  show(fakeHost({ stock: true, templates: true }).api, <RecipeList locale="en" />);
  const chili = await screen.findByRole("row", { name: /Test Chili/u });
  expect(within(chili).getAllByText("Main").length).toBeGreaterThan(0);
  // A template from before types says it has none, and only "All types" holds it.
  expect(within(screen.getByRole("row", { name: /Test Bowl/u })).getAllByText("No type").length).toBeGreaterThan(0);
  expect(screen.getByRole("button", { name: /^All types ?3$/u }).getAttribute("aria-pressed")).toBe("true");
  expect(screen.getByRole("button", { name: /^Snack ?0$/u })).toBeTruthy();
  await user.click(screen.getByRole("button", { name: /^Ingredient ?1$/u }));
  expect(screen.getAllByRole("row").slice(1).map((row) => within(row).getByRole("link").textContent)).toEqual([expect.stringContaining("Test Sauce")]);
  expect(screen.getByRole("button", { name: /^All ?1$/u })).toBeTruthy();
  await user.click(screen.getByRole("button", { name: /^Cookable now ?1$/u }));
  expect(screen.getByRole("button", { name: /^Main ?0$/u })).toBeTruthy();
});

test("E12: templates are listed with the recipes by name, marked, and open their editor", async () => {
  const user = userEvent.setup();
  show(fakeHost({ stock: true, templates: true }).api, <RecipeList locale="en" />);
  const link = await screen.findByRole("link", { name: /^Test Bowl ?Template$/u });
  expect(link.getAttribute("href")).toBe(`/recipes/templates/${uuid(50)}`);
  expect(screen.getAllByRole("row").slice(1).map((row) => within(row).getByRole("link").textContent)).toEqual(["Test BowlTemplate", "Test Chili", "Test Sauce"]);
  expect(screen.getByRole("link", { name: "New template" }).getAttribute("href")).toBe("/recipes/templates/new");
  const row = screen.getByRole("row", { name: /Test Bowl/u });
  expect(within(row).getByText("Never")).toBeTruthy();
  expect(await within(row).findByText("Missing 2: Test Beans, Garnish")).toBeTruthy();
  await user.click(screen.getByRole("button", { name: /^Cookable now ?1$/u }));
  expect(screen.queryByRole("link", { name: /Test Bowl/u })).toBeNull();
  await user.click(screen.getByRole("button", { name: /^All ?3$/u }));
  await user.type(screen.getByRole("searchbox"), "bowl");
  await waitFor(() => { expect(screen.queryByRole("link", { name: "Test Chili" })).toBeNull(); });
  expect(screen.getByRole("link", { name: /Test Bowl/u })).toBeTruthy();
});

test("F14: a template says when a meal made from it was last cooked", async () => {
  show(fakeHost({ templates: true, cooked: "2026-01-01T10:00:00.000Z" }).api, <RecipeList locale="en" />);
  const row = await screen.findByRole("row", { name: /Test Bowl/u });
  expect(row.textContent).not.toContain("Never");
  expect(row.textContent).toMatch(/Jan/u);
});

test("F14: the recipe of a planned meal can be cooked but not edited", async () => {
  show(fakeHost({ ofMeal: true }).api, <RecipePage locale="en" recipeId={CHILI} food={foodPanel} />);
  expect(await screen.findByRole("link", { name: "Start cooking" })).toBeTruthy();
  expect(screen.queryByRole("link", { name: "Edit" })).toBeNull();
});

test("E12: a template is found by its parts and the foods it allows", async () => {
  const user = userEvent.setup();
  show(fakeHost({ templates: true }).api, <RecipeList locale="en" />);
  const search = await screen.findByRole("searchbox");
  for (const [typed, chili] of [["garnish", 0], ["onions", 1], ["test gone", 0]] as const) {
    await user.clear(search);
    await user.type(search, typed);
    await waitFor(() => { expect(screen.queryAllByRole("link", { name: "Test Chili" })).toHaveLength(chili); });
    expect(screen.getByRole("link", { name: /Test Bowl/u })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Test Sauce" })).toBeNull();
  }
});

test("E8: the filter and its count include a template that can be made; one that couldn't be worked out says nothing", async () => {
  const user = userEvent.setup();
  show(fakeHost({ stock: true, templates: true, bowl: [] }).api, <RecipeList locale="en" />);
  await user.click(await screen.findByRole("button", { name: /^Cookable now ?2$/u }));
  expect(screen.getByRole("link", { name: /Test Bowl/u })).toBeTruthy();
  expect(screen.queryByRole("link", { name: "Test Chili" })).toBeNull();
  cleanup();
  show(fakeHost({ stock: true, templates: true, bowl: null }).api, <RecipeList locale="en" />);
  expect(await screen.findByRole("button", { name: /^Cookable now ?1$/u })).toBeTruthy();
  expect(within(screen.getByRole("row", { name: /Test Bowl/u })).getByText("–")).toBeTruthy();
});

test("without stock there is no stock column or filter", async () => {
  show(fakeHost().api, <RecipeList locale="en" />);
  expect(await screen.findByRole("link", { name: "Test Chili" })).toBeTruthy();
  expect(screen.queryByRole("columnheader", { name: "Stock" })).toBeNull();
  expect(screen.queryByRole("button", { name: /Cookable now/u })).toBeNull();
});

test("E8: the page says what there is of each ingredient and what is missing to make the rest of a dish", async () => {
  show(fakeHost({ stock: true }).api, <RecipePage locale="en" recipeId={CHILI} food={foodPanel} />);
  expect(await screen.findByText("2 foods are missing or short.")).toBeTruthy();
  expect(screen.getByRole("columnheader", { name: "Amount / in stock" })).toBeTruthy();
  const [onions, sauce] = screen.getAllByRole("row").slice(1);
  expect(onions?.textContent).toContain("200 g / 150 g");
  expect(sauce?.textContent).toContain("300 g / 50 g");
  expect(screen.getByText("100 g in the freezer")).toBeTruthy();
  expect(await screen.findByText("to make the rest, missing: Test Beans")).toBeTruthy();
});

test("E9a: a converted recipe shows the pasted lines on request", async () => {
  const user = userEvent.setup();
  show(fakeHost({ pasted: true }).api, <RecipePage locale="en" recipeId={CHILI} food={foodPanel} />);
  const toggle = await screen.findByRole("button", { name: "Show original amounts" });
  expect(screen.queryByText("Original: 2 test onions")).toBeNull();
  await user.click(toggle);
  expect(screen.getByText("Original: 2 test onions")).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Hide original amounts" }));
  expect(screen.queryByText("Original: 2 test onions")).toBeNull();
});

test("E9a: a recipe that wasn't pasted offers no original amounts", async () => {
  show(fakeHost().api, <RecipePage locale="en" recipeId={CHILI} food={foodPanel} />);
  await screen.findByRole("table");
  expect(screen.queryByRole("button", { name: "Show original amounts" })).toBeNull();
});

/** Whether the screen has room for a panel beside the recipe. */
function screenIs(wide: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: wide, media: query, addEventListener: () => undefined, removeEventListener: () => undefined }));
}

test("E1: on a wide screen choosing an ingredient opens its food beside the recipe, and closing returns to the name", async () => {
  screenIs(true);
  const user = userEvent.setup();
  show(fakeHost().api, <RecipePage locale="en" recipeId={CHILI} food={foodPanel} />);
  const step = await screen.findByRole("list", { name: "Ingredients of step 2" });
  const name = within(step).getByRole("button", { name: "Test Sauce" });
  await user.click(name);
  const panel = screen.getByRole("complementary", { name: "Test Sauce" });
  expect(within(panel).getByText(`Food ${SAUCE_DISH}`)).toBeTruthy();
  await user.click(within(screen.getByRole("table")).getByRole("button", { name: "Test Onions" }));
  expect(within(screen.getByRole("complementary", { name: "Test Onions" })).getByText(`Food ${ONIONS}`)).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Close the food" }));
  expect(screen.queryByRole("complementary")).toBeNull();
  expect(document.activeElement?.textContent).toBe("Test Onions");
});

test("E1: on a small screen the food opens over the recipe", async () => {
  screenIs(false);
  const user = userEvent.setup();
  show(fakeHost().api, <RecipePage locale="en" recipeId={CHILI} food={foodPanel} />);
  await user.click(within(await screen.findByRole("table")).getByRole("button", { name: "Test Onions" }));
  const sheet = screen.getByRole("dialog", { name: "Test Onions" });
  expect(within(sheet).getByText(`Food ${ONIONS}`)).toBeTruthy();
  await user.click(within(sheet).getByRole("button", { name: "Close the food" }));
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("E1: the panel opens on the stock and swaps to the food, keeping what was typed, and stays on the chosen tab", async () => {
  screenIs(true);
  const user = userEvent.setup();
  const food = (id: string) => <input aria-label={`Name of ${id}`} />;
  show(fakeHost().api, <RecipePage locale="en" recipeId={CHILI} food={food} stock={(id) => <p>{`Stock of ${id}`}</p>} />);
  const table = await screen.findByRole("table");
  await user.click(within(table).getByRole("button", { name: "Test Onions" }));
  expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual(["Stock", "Food"]);
  expect(screen.getByRole("tab", { name: "Stock" }).getAttribute("aria-selected")).toBe("true");
  expect(screen.getByRole("tabpanel").textContent).toBe(`Stock of ${ONIONS}`);
  await user.click(screen.getByRole("tab", { name: "Food" }));
  await user.type(screen.getByRole("textbox", { name: `Name of ${ONIONS}` }), "typed");
  await user.click(screen.getByRole("tab", { name: "Stock" }));
  expect(screen.getByRole("tabpanel").textContent).toBe(`Stock of ${ONIONS}`);
  await user.click(screen.getByRole("tab", { name: "Food" }));
  expect(screen.getByRole("textbox", { name: `Name of ${ONIONS}` })).toHaveProperty("value", "typed");

  await user.click(screen.getByRole("tab", { name: "Stock" }));
  await user.click(within(table).getByRole("button", { name: "Test Sauce" }));
  expect(screen.getByRole("tab", { name: "Stock" }).getAttribute("aria-selected")).toBe("true");
  expect(screen.getByRole("tabpanel").textContent).toBe(`Stock of ${SAUCE_DISH}`);
});

test("E1: a food used in two steps is listed once, with its amounts added up, and each step keeps its own", async () => {
  const user = userEvent.setup();
  show(fakeHost({ twice: true }).api, <RecipePage locale="en" recipeId={CHILI} food={foodPanel} />);
  const rows = () => screen.getAllByRole("row").slice(1).map((row) => row.textContent);
  await screen.findByRole("table");
  expect(rows()).toEqual(["Test Onions5 g of it optional205 g", "Test Saucefrom the recipe Test Sauce300 g"]);
  expect(within(screen.getByRole("list", { name: "Ingredients of step 2" })).getByText("5 g")).toBeTruthy();
  const times = screen.getByRole("textbox", { name: "Times the recipe" });
  await user.clear(times);
  await user.type(times, "2");
  await waitFor(() => { expect(rows()[0]).toBe("Test Onions10 g of it optional410 g"); });
});

test("E11: cook mode gathers a food used in two steps at once", async () => {
  const user = userEvent.setup();
  show(fakeHost({ twice: true }).api, <CookMode locale="en" recipeId={CHILI} make={null} />);
  await user.click(await screen.findByRole("checkbox", { name: /^205 g\s*Test Onions/u }));
  expect(screen.getByText("1 of 2 gathered")).toBeTruthy();
  await user.click(screen.getByRole("checkbox", { name: /300 g\s*Test Sauce/u }));
  expect(screen.getByText("All gathered")).toBeTruthy();
  expect(screen.getByRole("checkbox", { name: /^5 g\s*Test Onions/u })).toHaveProperty("checked", false);
});

test("the page lists the ingredients in step order and scales every amount", async () => {
  const user = userEvent.setup();
  show(fakeHost().api, <RecipePage locale="en" recipeId={CHILI} food={foodPanel} />);
  expect(await screen.findByText("Finished weight 500 g, estimated.")).toBeTruthy();
  const rows = () => screen.getAllByRole("row").slice(1).map((row) => row.textContent);
  expect(rows()).toEqual(["Test Onions200 g", "Test Saucefrom the recipe Test Sauce300 g"]);

  expect(screen.getByRole("button", { name: "Make less" })).toHaveProperty("disabled", true);
  await user.click(screen.getByRole("button", { name: "Make more" }));
  await waitFor(() => { expect(rows()[0]).toBe("Test Onions400 g"); });
  expect(screen.getByText("Makes 1,000 g")).toBeTruthy();
  const times = screen.getByRole("textbox", { name: "Times the recipe" });
  await user.clear(times);
  // A box that can't be read says so and leaves the amounts as they were.
  expect(screen.getByRole("alert").textContent).toBe("Type a number above 0, such as 1.5.");
  expect(rows()[0]).toBe("Test Onions400 g");
  await user.type(times, "2");
  await waitFor(() => { expect(rows()[0]).toBe("Test Onions400 g"); });
  expect(within(screen.getByRole("list", { name: "Ingredients of step 2" })).getByText("600 g")).toBeTruthy();

  await user.click(screen.getByRole("button", { name: "Make less" }));
  expect(rows()[0]).toBe("Test Onions200 g");
  expect(screen.getByRole("link", { name: "Test Chili in the food list" }).getAttribute("href")).toBe(`/foods/${CHILI_DISH}`);
});

test("a new recipe says what is missing only once Save is pressed, then saves a category made in place first", async () => {
  const user = userEvent.setup();
  const host = fakeHost();
  const saved: string[] = [];
  show(host.api, editor(undefined, saved));
  const save = await screen.findByRole("button", { name: "Save" });
  expect(screen.queryByRole("alert")).toBeNull();
  await user.click(save);
  expect(screen.getByRole("alert").textContent).toContain("3 things to put right before you can save");
  expect(screen.getByRole("alert").textContent).toContain("Type: choose a type.");
  expect(screen.getByRole("alert").textContent).toContain("Step 1: write what to do.");
  expect(save).toHaveProperty("disabled", true);
  expect(screen.getByText("Can't save yet: 3 things to put right.")).toBeTruthy();

  await user.type(screen.getByRole("textbox", { name: /^Name/u }), "Test Stew");
  await user.click(screen.getByRole("button", { name: "Snack" }));
  await user.type(screen.getByRole("textbox", { name: "Instructions for step 1" }), "Boil.");
  await user.type(screen.getByRole("combobox", { name: "Food" }), "Test Lentils");
  await user.click(screen.getByRole("option", { name: "Create the category “Test Lentils”" }));
  await user.selectOptions(screen.getByRole("combobox", { name: "Unit for Test Lentils" }), "ml");
  await user.type(screen.getByRole("textbox", { name: "Amount of Test Lentils" }), "250");
  await user.click(save);

  await waitFor(() => { expect(saved).toHaveLength(1); });
  const [category, made] = host.writes();
  expect(category).toMatchObject({ path: "createFood", input: { kind: "category", name: "Test Lentils", measure: "ml" } });
  expect(made).toMatchObject({ path: "createRecipe", input: { name: "Test Stew", type: "snack", steps: [{ text: "Boil." }], ingredients: [{ food_id: category?.input["id"], amount: 250 }] } });
});

test("the picker offers foods and dishes, not the recipe's own, and buttons move steps and lines", async () => {
  const user = userEvent.setup();
  const host = fakeHost();
  show(host.api, editor(CHILI));
  // Down from the only line of step 1 takes it into step 2, which is then moved to the top.
  await user.click(await screen.findByRole("button", { name: "Move Test Onions down" }));
  await user.click(screen.getByRole("button", { name: "Move step 2 up" }));
  await user.click(screen.getByRole("button", { name: "Add an ingredient to step 1" }));
  const boxes = screen.getAllByRole("combobox", { name: "Food" });
  const last = boxes.find((box) => box instanceof HTMLInputElement && box.value === "");
  if (last === undefined) {
    throw new Error("an empty food box was expected");
  }
  await user.type(last, "Test");
  expect(screen.getByRole("option", { name: /Test Sauce/u })).toBeTruthy();
  expect(screen.queryByRole("option", { name: /Test Chili/u })).toBeNull();
  await user.click(screen.getByRole("option", { name: /Test Beans/u }));
  await user.type(screen.getByRole("textbox", { name: "Amount of Test Beans" }), "50");
  await user.click(screen.getByRole("button", { name: "Save" }));

  await waitFor(() => { expect(host.writes()).toHaveLength(1); });
  expect(host.writes()[0]).toMatchObject({
    path: "updateRecipe",
    input: { expected_updated_at: VERSION, steps: [{ text: "Simmer." }, { text: "Fry the onions." }], ingredients: [{ food_id: ONIONS, step_id: uuid(21) }, { food_id: SAUCE_DISH, step_id: uuid(21) }, { food_id: BEANS, step_id: uuid(21) }] },
  });
});

test("a new step comes with an empty line, its food box focused, which saves as no ingredient", async () => {
  const user = userEvent.setup();
  const host = fakeHost();
  show(host.api, editor(CHILI));
  await user.click(await screen.findByRole("button", { name: "Add a step" }));
  const food = document.activeElement;
  expect(food?.getAttribute("role")).toBe("combobox");
  expect(food?.closest("ul")?.getAttribute("aria-label")).toBe("Ingredients of step 3");
  await user.type(screen.getByRole("textbox", { name: "Instructions for step 3" }), "Rest.");
  await user.click(screen.getByRole("button", { name: "Save" }));

  await waitFor(() => { expect(host.writes()).toHaveLength(1); });
  expect(host.writes()[0]).toMatchObject({ path: "updateRecipe", input: { steps: [{ text: "Fry the onions." }, { text: "Simmer." }, { text: "Rest." }] } });
  expect(host.writes()[0]?.input["ingredients"]).toHaveLength(2);
});

test("adding an ingredient puts the focus on its food box, and moving a line doesn't take it back", async () => {
  const user = userEvent.setup();
  show(fakeHost().api, editor(CHILI));
  await user.click(await screen.findByRole("button", { name: "Add an ingredient to step 1" }));
  const box = document.activeElement;
  expect(box?.getAttribute("role")).toBe("combobox");
  expect(box).toHaveProperty("value", "");
  expect(box?.getAttribute("aria-expanded")).toBe("true");
  // Down from the end of step 1 takes the new line into step 2, where it is drawn anew.
  await user.click(screen.getByRole("button", { name: "Move ingredient 2 down" }));
  expect(document.activeElement?.getAttribute("role")).not.toBe("combobox");
});

test("a deleted food is named on its line as soon as the recipe opens", async () => {
  show(fakeHost({ ingredient: GONE }).api, editor(CHILI));
  expect((await screen.findByRole("alert")).textContent).toContain("Step 1, Test Gone: this food was deleted. Choose another.");
  expect(screen.getByRole("button", { name: "Save" })).toHaveProperty("disabled", true);
});

test("a refused save keeps what was typed and says why", async () => {
  const user = userEvent.setup();
  show(fakeHost({ refuse: "updateRecipe" }).api, editor(CHILI));
  const name = await screen.findByRole("textbox", { name: /^Name/u });
  await user.clear(name);
  await user.type(name, "Test Chili mild");
  await user.click(screen.getByRole("button", { name: "Save" }));
  expect(await screen.findByText("Someone changed this recipe since you opened it. Reload and make your changes again.")).toBeTruthy();
  expect(name).toHaveProperty("value", "Test Chili mild");
});

test("deleting asks once and names the recipes that use this one", async () => {
  const user = userEvent.setup();
  const host = fakeHost({ open: "sauce" });
  const done: string[] = [];
  show(host.api, editor(SAUCE, done));
  await user.click(await screen.findByRole("button", { name: "Delete recipe" }));
  await waitFor(() => { expect(screen.getByRole("alertdialog").textContent).toContain("This recipe uses it: Test Chili."); });
  await user.click(screen.getByRole("button", { name: "Yes, delete Test Sauce" }));
  await waitFor(() => { expect(done).toEqual(["deleted"]); });
  expect(host.writes().map((call) => call.path)).toEqual(["archiveRecipe"]);
});

const PERSON = uuid(60);
const DINNER = uuid(61);
const MEAL = uuid(62);
/** The plan as the shell hands it over, parsed as it would be. */
const planOf = (meals: readonly { done: boolean }[]) =>
  ({
    today: LocalDate.parse("2026-03-01"),
    slots: [{ id: MealSlotId.parse(DINNER), name: "Dinner" }],
    meals: meals.map(({ done }) => ({ entry_id: PlanEntryId.parse(MEAL), recipe_id: RecipeId.parse(CHILI), slot_id: MealSlotId.parse(DINNER), date: LocalDate.parse("2026-03-01"), done, portions: [] })),
    people: [{ person_id: PersonId.parse(PERSON), name: "Alex", colour: "blue" }],
  }) satisfies LogMealPlan;

const logMeal = (props: Partial<LogMealProps> = {}) => <LogMeal locale="en" recipeId={CHILI} templateId={null} make={null} entryId={null} plan={null} onSaved={() => undefined} {...props} />;
const sentCook = (host: ReturnType<typeof fakeHost>) => host.calls.find((call) => call.path === "cookRecipe")?.input;
const save = () => screen.getByRole("button", { name: "Save meal" });

test("F8: without a plan, a row asks which product, and what was used is saved with the leftovers", async () => {
  const user = userEvent.setup();
  const host = fakeHost();
  const saved = vi.fn();
  show(host.api, logMeal({ onSaved: saved }));
  expect(await screen.findByRole("heading", { name: "Log a meal" })).toBeTruthy();
  expect(await screen.findByText("300 g in stock, loose. 100 g left after")).toBeTruthy();
  expect(save()).toHaveProperty("disabled", true);
  expect(screen.getByText("Can’t save yet: choose which test sauce you used.")).toBeTruthy();
  await user.click(within(screen.getByRole("group", { name: "Test Sauce" })).getByRole("button", { name: "Left it out" }));

  const amount = screen.getByRole("textbox", { name: "How much Test Onions was used" });
  await user.clear(amount);
  await user.type(amount, "400");
  expect(screen.getByText("100 g more than in stock. Stock goes to 0.")).toBeTruthy();
  await user.clear(amount);
  await user.type(amount, "300");
  expect(screen.getByText("300 g in stock, loose. Used up")).toBeTruthy();

  await user.type(screen.getByRole("textbox", { name: /Eaten now/u }), "200");
  expect(screen.getByText("300 g, as one package of Test Chili (leftovers).")).toBeTruthy();
  expect(screen.getByRole("textbox", { name: /Best before date/u })).toHaveProperty("value", "04-03-26");
  await user.click(screen.getByRole("checkbox", { name: "Put it in the freezer" }));
  expect(screen.getByRole("textbox", { name: /Best before date/u })).toHaveProperty("value", "30-05-26");
  await user.click(screen.getByRole("checkbox", { name: "Save as the recipe's finished weight" }));
  await waitFor(() => { expect(save()).toHaveProperty("disabled", false); });
  await user.click(save());

  await waitFor(() => { expect(saved).toHaveBeenCalledWith(CHILI, null); });
  expect(sentCook(host)).toMatchObject({
    recipe_id: CHILI,
    made_g: 500,
    eaten_g: 200,
    save_finished_weight: true,
    used: [{ for_food: ONIONS, food_id: ONIONS, amount: 300 }],
    target_g: null,
    without: [],
    meal: null,
    leftovers: { frozen: true, date: "2026-05-30", date_is_default: true },
  });
});

test("F15: a meal planned today is marked, with the rest given to whoever is left", async () => {
  const user = userEvent.setup();
  const host = fakeHost();
  const saved = vi.fn();
  show(host.api, logMeal({ plan: planOf([{ done: false }]), onSaved: saved }));
  expect(await screen.findByText("Planned for today: Dinner. Saving marks it as cooked.")).toBeTruthy();
  await user.click(within(await screen.findByRole("group", { name: "Test Sauce" })).getByRole("button", { name: /Test Beans/u }));
  await user.click(screen.getByRole("button", { name: "Alex ate the rest, 500 g" }));
  await waitFor(() => { expect(save()).toHaveProperty("disabled", false); });
  await user.click(save());

  await waitFor(() => { expect(saved).toHaveBeenCalledWith(CHILI, "2026-03-01"); });
  expect(sentCook(host)).toMatchObject({
    eaten_g: 500,
    used: [{ for_food: ONIONS, food_id: ONIONS, amount: 200 }, { for_food: SAUCE_DISH, food_id: BEANS, amount: 300 }],
    meal: { entry_id: MEAL, eaten: [{ person_id: PERSON, grams: 500 }] },
    leftovers: null,
  });
});

test("F15: a meal not planned is added to today once a meal is chosen", async () => {
  const user = userEvent.setup();
  const host = fakeHost();
  show(host.api, logMeal({ plan: planOf([]) }));
  await user.click(within(await screen.findByRole("group", { name: "Test Sauce" })).getByRole("button", { name: "Left it out" }));
  await user.type(screen.getByRole("textbox", { name: "How much Alex ate" }), "200");
  expect(screen.getByText("Can’t save yet: choose a meal.")).toBeTruthy();
  await user.selectOptions(screen.getByRole("combobox", { name: /^Meal/u }), "Dinner");
  await waitFor(() => { expect(save()).toHaveProperty("disabled", false); });
  await user.click(save());

  await waitFor(() => { expect(sentCook(host)).toBeDefined(); });
  expect(sentCook(host)?.["meal"]).toMatchObject({ eaten: [{ person_id: PERSON, grams: 200 }], add: { date: "2026-03-01", slot_id: DINNER } });
});

test("F15: a meal is logged for any of the six days before, with that day's planned meal and leftovers dated from it", async () => {
  const user = userEvent.setup();
  const host = fakeHost();
  const plan = planOf([{ done: false }]);
  show(host.api, logMeal({ plan: { ...plan, today: LocalDate.parse("2026-03-03") } }));
  const day = await screen.findByRole("combobox", { name: /^Day/u });
  expect(within(day).getAllByRole("option").map((option) => option.textContent)).toEqual(["Today, Mar 3", "Yesterday, Mar 2", "Sun, Mar 1", "Sat, Feb 28", "Fri, Feb 27", "Thu, Feb 26", "Wed, Feb 25"]);
  expect(screen.queryByText("Planned for today: Dinner. Saving marks it as cooked.")).toBeNull();
  await user.selectOptions(day, "Sun, Mar 1");
  expect(await screen.findByText("Planned for Sun, Mar 1: Dinner. Saving marks it as cooked.")).toBeTruthy();
  await user.click(within(await screen.findByRole("group", { name: "Test Sauce" })).getByRole("button", { name: "Left it out" }));
  await user.type(screen.getByRole("textbox", { name: "How much Alex ate" }), "200");
  expect(screen.getByRole("textbox", { name: /Best before date/u })).toHaveProperty("value", "04-03-26");
  await user.selectOptions(day, "Sat, Feb 28");
  expect(screen.getByRole("textbox", { name: /Best before date/u })).toHaveProperty("value", "03-03-26");
  await user.selectOptions(screen.getByRole("combobox", { name: /^Meal/u }), "Dinner");
  await waitFor(() => { expect(save()).toHaveProperty("disabled", false); });
  await user.click(save());

  await waitFor(() => { expect(sentCook(host)).toBeDefined(); });
  expect(sentCook(host)?.["meal"]).toMatchObject({ add: { date: "2026-02-28", slot_id: DINNER } });
});

test("F15: with no recipe in the address, choosing one fills in its foods", async () => {
  const user = userEvent.setup();
  show(fakeHost().api, logMeal({ recipeId: null }));
  await user.type(await screen.findByRole("textbox", { name: "What was it?" }), "Chili");
  await user.click(await screen.findByRole("button", { name: /Test Chili/u }));
  expect(await screen.findByRole("group", { name: "Test Onions" })).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Choose something else" }));
  expect(screen.getByRole("textbox", { name: "What was it?" })).toBeTruthy();
});

test("F15: a template asks what went in each group, fills in only a group of one food and saves what was said", async () => {
  const user = userEvent.setup();
  const host = fakeHost({ templates: true });
  const saved = vi.fn();
  show(host.api, logMeal({ recipeId: null, templateId: uuid(50), plan: planOf([]), onSaved: saved }));
  expect(await screen.findByText("Answer what went in the bowl. The template stays as it is.")).toBeTruthy();
  const beans = await screen.findByRole("group", { name: "Test Beans" });
  expect(within(beans).getByText("60 g per person")).toBeTruthy();
  expect(within(beans).getByRole("textbox", { name: "How much Test Beans was used" })).toHaveProperty("value", "60");
  const garnish = screen.getByRole("group", { name: "Garnish" });
  expect(within(garnish).getByText("5 g per person")).toBeTruthy();
  expect(screen.getByText("Can’t save yet: choose which garnish you used.")).toBeTruthy();
  await user.click(within(garnish).getByRole("button", { name: /Test Onions/u }));
  // A food the person picks has its amount typed.
  expect(screen.getByText("Can’t save yet: type how much Test Onions was used.")).toBeTruthy();
  await user.type(screen.getByRole("textbox", { name: "How much Test Onions was used" }), "8");
  expect(screen.getByRole("textbox", { name: "How much was made" })).toHaveProperty("value", "68");
  await user.type(screen.getByRole("textbox", { name: "How much Alex ate" }), "68");
  await user.selectOptions(screen.getByRole("combobox", { name: /^Meal/u }), "Dinner");
  await waitFor(() => { expect(save()).toHaveProperty("disabled", false); });
  await user.click(save());

  await waitFor(() => { expect(saved).toHaveBeenCalled(); });
  expect(host.calls.find((call) => call.path === "logMeal")?.input).toMatchObject({
    name: "Test Bowl",
    template_id: uuid(50),
    used: [{ food_id: BEANS, amount: 60 }, { food_id: ONIONS, amount: 8 }],
    meal: { eaten: [{ person_id: PERSON, grams: 68 }] },
  });
});

test("F15: a meal by name is made of the foods added, weighs their sum and needs someone to have eaten", async () => {
  const user = userEvent.setup();
  const host = fakeHost();
  const saved = vi.fn();
  show(host.api, logMeal({ recipeId: null, plan: planOf([]), onSaved: saved }));
  expect(await screen.findByText("Can’t save yet: say what it was.")).toBeTruthy();
  await user.type(screen.getByRole("textbox", { name: "What was it?" }), "Test Toast");
  expect(screen.getByText("Can’t save yet: add at least one food.")).toBeTruthy();
  expect(screen.getByText("Fills in as you add foods.")).toBeTruthy();
  await user.type(screen.getByRole("combobox", { name: "Add a product or recipe" }), "Onions");
  await user.click(screen.getByRole("option", { name: /Test Onions/u }));
  await user.type(screen.getByRole("textbox", { name: "How much Test Onions was used" }), "70");
  expect(screen.getByRole("textbox", { name: "How much was made" })).toHaveProperty("value", "70");
  expect(screen.getByText("The foods add up to 70 g. Change it if you weighed the meal.")).toBeTruthy();
  expect(screen.getByText("Can’t save yet: type what at least one person ate.")).toBeTruthy();
  await user.type(screen.getByRole("textbox", { name: "How much Alex ate" }), "70");
  await user.selectOptions(screen.getByRole("combobox", { name: /^Meal/u }), "Dinner");
  await waitFor(() => { expect(save()).toHaveProperty("disabled", false); });
  await user.click(save());

  await waitFor(() => { expect(saved).toHaveBeenCalled(); });
  const sent = host.calls.find((call) => call.path === "logMeal")?.input;
  expect(sent).toMatchObject({
    name: "Test Toast",
    made_g: 70,
    eaten_g: 70,
    used: [{ food_id: ONIONS, amount: 70 }],
    meal: { eaten: [{ person_id: PERSON, grams: 70 }], add: { date: "2026-03-01", slot_id: DINNER } },
    leftovers: null,
  });
  expect(saved).toHaveBeenCalledWith(sent?.["recipe_id"], "2026-03-01");
});

test("F15: leftovers of a meal by name ask for a date, and a refused save sends new IDs next time", async () => {
  const user = userEvent.setup();
  const host = fakeHost({ refuse: "meal" });
  show(host.api, logMeal({ recipeId: null, plan: planOf([]) }));
  await user.type(await screen.findByRole("textbox", { name: "What was it?" }), "Test Toast");
  await user.type(screen.getByRole("combobox", { name: "Add a product or recipe" }), "Onions");
  await user.click(screen.getByRole("option", { name: /Test Onions/u }));
  await user.type(screen.getByRole("textbox", { name: "How much Test Onions was used" }), "70");
  await user.type(screen.getByRole("textbox", { name: "How much Alex ate" }), "50");
  await user.selectOptions(screen.getByRole("combobox", { name: /^Meal/u }), "Dinner");
  expect(screen.getByText("20 g, as one package of Test Toast (leftovers).")).toBeTruthy();
  expect(screen.getByText("This meal has no shelf life yet, so type a date.")).toBeTruthy();
  await user.type(screen.getByRole("textbox", { name: /Best before date/u }), "05-03-26");
  const sent = () => host.calls.filter((call) => call.path === "logMeal").map((call) => call.input);
  await waitFor(() => { expect(save()).toHaveProperty("disabled", false); });
  await user.click(save());
  expect(await screen.findByRole("alert")).toBeTruthy();
  await waitFor(() => { expect(save()).toHaveProperty("disabled", false); });
  await user.click(save());
  await waitFor(() => { expect(sent()).toHaveLength(2); });
  const [first, second] = sent();
  expect(first?.["leftovers"]).toMatchObject({ date: "2026-03-05", date_is_default: false });
  expect([second?.["id"], second?.["recipe_id"] === first?.["recipe_id"], second?.["output_food_id"] === first?.["output_food_id"]]).toEqual([first?.["id"], false, false]);
});

test("E11: cook mode shows the steps once everything is gathered, keeps its ticks over a reload and writes nothing", async () => {
  const user = userEvent.setup();
  const host = fakeHost();
  show(host.api, <CookMode locale="en" recipeId={CHILI} make="1000" />);
  expect(await screen.findByRole("heading", { name: "Cooking Test Chili" })).toBeTruthy();
  expect(screen.getByText("Making about 1,000 g.")).toBeTruthy();
  expect(screen.getByText("0 of 2 gathered")).toBeTruthy();
  expect(screen.getByText("The steps come next")).toBeTruthy();
  // Ticked one by one, the last one brings the steps as "Got everything" does.
  await user.click(screen.getByRole("checkbox", { name: /400 g\s*Test Onions/u }));
  expect(screen.getByText("1 of 2 gathered")).toBeTruthy();
  await user.click(screen.getByRole("checkbox", { name: /600 g\s*Test Sauce/u }));
  expect(screen.getByText("All gathered")).toBeTruthy();
  expect(screen.getByText("0 of 2 done")).toBeTruthy();
  await user.click(screen.getByRole("checkbox", { name: "Got everything" }));
  expect(screen.getByRole("button", { name: "Show or hide the ingredients" }).getAttribute("aria-expanded")).toBe("false");
  const [done] = screen.getAllByRole("checkbox", { name: "Done" });
  if (done === undefined) {
    throw new Error("no step");
  }
  await user.click(done);
  expect(screen.getByText("1 of 2 done")).toBeTruthy();

  cleanup();
  show(host.api, <CookMode locale="en" recipeId={CHILI} make="1000" />);
  expect(await screen.findByText("1 of 2 done")).toBeTruthy();
  expect(screen.getByRole("checkbox", { name: "Got everything" })).toHaveProperty("checked", true);
  expect(screen.getByRole("link", { name: "Cooked" }).getAttribute("href")).toBe(`/log?recipe=${CHILI}&make=1000`);
  expect(host.calls.filter((call) => !/^(get|list|scale|check|plan|personSettings)/u.test(call.path))).toEqual([]);
});

const WARNING = "This uses food past its date";

test("E8a: the recipe's page warns only when it relies on food past its date", async () => {
  show(fakeHost({ stock: true, old: "relied on" }).api, <RecipePage locale="en" recipeId={CHILI} food={foodPanel} />);
  const warning = await screen.findByRole("region", { name: WARNING });
  await waitFor(() => { expect(warning.textContent).toContain("Test Onions – overdue, best before Feb 28, 2026: check it"); });
  cleanup();
  for (const old of ["optional", undefined] as const) {
    const host = fakeHost(old === undefined ? { stock: true } : { stock: true, old });
    show(host.api, <RecipePage locale="en" recipeId={CHILI} food={foodPanel} />);
    await screen.findByText("2 foods are missing or short.");
    await waitFor(() => { expect(host.calls.some((call) => call.path === "planCook")).toBe(true); });
    expect(screen.queryByRole("region", { name: WARNING })).toBeNull();
    cleanup();
  }
});

test("D7a: cook mode asks about food past its date first, with nothing picked, and the confirmation doesn't ask again", async () => {
  const user = userEvent.setup();
  const host = fakeHost({ stock: true, old: "relied on" });
  show(host.api, <CookMode locale="en" recipeId={CHILI} make={null} />);
  const question = await screen.findByRole("group", { name: "Test Onions" });
  expect(screen.queryByRole("heading", { name: "Cooking Test Chili" })).toBeNull();
  expect(within(question).getAllByRole("radio").filter((radio) => radio instanceof HTMLInputElement && radio.checked)).toEqual([]);
  await user.click(screen.getByRole("button", { name: "Continue" }));
  expect(within(question).getByRole("alert").textContent).toBe("Choose whether to use it.");
  await user.click(within(question).getByRole("radio", { name: "Use it" }));
  await user.click(screen.getByRole("button", { name: "Continue" }));
  expect(await screen.findByRole("heading", { name: "Cooking Test Chili" })).toBeTruthy();
  expect(screen.getByRole("region", { name: WARNING })).toBeTruthy();
  cleanup();

  const saved: string[] = [];
  show(host.api, logMeal({ onSaved: (id) => { saved.push(id); } }));
  await user.click(within(await screen.findByRole("group", { name: "Test Sauce" })).getByRole("button", { name: "Left it out" }));
  await user.type(screen.getByRole("textbox", { name: /Eaten now/u }), "500");
  expect(screen.getByRole("region", { name: WARNING })).toBeTruthy();
  await waitFor(() => { expect(save()).toHaveProperty("disabled", false); });
  await user.click(save());
  await waitFor(() => { expect(saved).toEqual([CHILI]); });
  expect(host.calls.find((call) => call.path === "cookRecipe")?.input["past_date_ok"]).toEqual([PACKAGE.id]);
  cleanup();

  // Nothing is remembered for the next cook.
  show(host.api, logMeal());
  expect(await screen.findByRole("group", { name: "Test Onions" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Continue" })).toBeTruthy();
});

test("D7a: saying no shows what is then missing before cooking, and cooking anyway takes nothing from the old package", async () => {
  const user = userEvent.setup();
  const host = fakeHost({ stock: true, old: "relied on" });
  show(host.api, <CookMode locale="en" recipeId={CHILI} make={null} />);
  await user.click(await screen.findByRole("radio", { name: "Don't use it" }));
  await user.click(screen.getByRole("button", { name: "Continue" }));
  expect(await screen.findByText(/Without it there isn't enough/u)).toBeTruthy();
  await waitFor(() => { expect(screen.getByRole("listitem").textContent).toBe("Test Onions200 g"); });
  expect(screen.getByRole("link", { name: "Back to the recipe" })).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Cook anyway" }));
  expect(await screen.findByRole("heading", { name: "Cooking Test Chili" })).toBeTruthy();
  expect(screen.queryByRole("region", { name: WARNING })).toBeNull();
  cleanup();
  show(host.api, logMeal());
  expect(await screen.findByRole("heading", { name: "Log a meal" })).toBeTruthy();
});

test("K7: an AI recipe is checked and cooked, in place of starting to cook it", async () => {
  show(fakeHost({ unverified: true }).api, <RecipePage locale="en" recipeId={CHILI} food={foodPanel} stock={foodPanel} />);
  expect((await screen.findByRole("link", { name: "Check and cook" })).getAttribute("href")).toBe(`/recipes/${CHILI}/convert`);
  expect(screen.queryByRole("link", { name: "Start cooking" })).toBeNull();
  expect(screen.getByText("Check the measurements the first time you cook it")).toBeTruthy();
});

test("E9c: the amounts AI worked out are filled in, and a weight that says another density asks before it is kept", async () => {
  const user = userEvent.setup();
  const host = fakeHost({ unverified: true });
  let cooking = 0;
  show(host.api, <ConvertPage locale="en" recipeId={CHILI} onCook={() => { cooking += 1; }} />);
  const box = await screen.findByRole<HTMLInputElement>("textbox", { name: "Grams of Test Onions" });
  expect(box.value).toBe("200");
  expect(screen.getByText("Test Onions, suggested 200 g")).toBeTruthy();
  await user.clear(box);
  await user.type(box, "700");
  await user.tab();
  expect(screen.getByText(/^That’s a lot for “1 cup test onions”/u)).toBeTruthy();
  await user.clear(box);
  await user.type(box, "300");
  await user.tab();
  expect(screen.getByText("1 of 2 measured out")).toBeTruthy();
  await user.click(await screen.findByRole("button", { name: "Update to 1.25 g/ml" }));
  await user.click(screen.getByRole("button", { name: "Start cooking" }));
  await waitFor(() => { expect(cooking).toBe(1); });
  expect(host.writes().map((call) => call.path)).toEqual(["convertRecipe", "updateFood"]);
  expect(host.writes()[0]?.input).toMatchObject({ id: CHILI, expected_updated_at: VERSION, lines: [{ id: uuid(30), food_id: ONIONS, amount: 300 }, { id: uuid(31), food_id: SAUCE_DISH, amount: 300 }] });
  expect(host.writes()[1]?.input).toMatchObject({ id: ONIONS, density: 1.25 });
});

test("E9c: an amount left as AI gave it says nothing about a density", async () => {
  const user = userEvent.setup();
  const host = fakeHost({ unverified: true });
  let cooking = 0;
  show(host.api, <ConvertPage locale="en" recipeId={CHILI} onCook={() => { cooking += 1; }} />);
  await user.click(await screen.findByRole("button", { name: "Start cooking" }));
  await waitFor(() => { expect(cooking).toBe(1); });
  expect(host.writes().map((call) => call.path)).toEqual(["convertRecipe"]);
});

test("E9c: a pasted recipe can't be cooked until every line has a food and an amount", async () => {
  const user = userEvent.setup();
  const host = fakeHost({ unconverted: true });
  let cooking = 0;
  show(host.api, <ConvertPage locale="en" recipeId={CHILI} onCook={() => { cooking += 1; }} />);
  const start = await screen.findByRole<HTMLButtonElement>("button", { name: "Start cooking" });
  expect(start.disabled).toBe(true);
  expect(screen.getByText("Not one of your foods yet")).toBeTruthy();
  await user.click(screen.getByRole("combobox", { name: "Which food is it?" }));
  await user.click(await screen.findByRole("option", { name: /Test Beans/u }));
  await user.type(screen.getByRole("textbox", { name: "Grams of Test Beans" }), "40");
  expect(start.disabled).toBe(false);
  await user.click(start);
  await waitFor(() => { expect(cooking).toBe(1); });
  expect(host.writes()[0]?.input).toMatchObject({ lines: [{ food_id: BEANS, amount: 40 }, { food_id: SAUCE_DISH, amount: 300 }] });
});

test("E1: a step's timer is checked and saved with the recipe, in seconds", async () => {
  const user = userEvent.setup();
  const host = fakeHost();
  show(host.api, <RecipeEditor locale="en" recipeId={CHILI} onSaved={() => undefined} onDeleted={() => undefined} />);
  await user.click(await screen.findByRole("button", { name: "Add a timer to step 2" }));
  await user.click(screen.getByRole("button", { name: "Save" }));
  expect(screen.getByText("give the timer a name and a time.")).toBeTruthy();
  expect(host.writes()).toEqual([]);
  await user.type(screen.getByRole("textbox", { name: "Name of the timer" }), "Simmer");
  await user.type(screen.getByRole("textbox", { name: "How long" }), "1,5");
  await user.selectOptions(screen.getByRole("combobox", { name: "Unit of time" }), "h");
  await user.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => { expect(host.writes()).toHaveLength(1); });
  expect(host.writes()[0]).toMatchObject({ path: "updateRecipe", input: { steps: [{ timers: [] }, { timers: [{ name: "Simmer", seconds: 5400 }] }] } });
});

test("E11: a timer started in cook mode runs, pauses, gets a minute more, is brought back and survives a reload", async () => {
  screenIs(false);
  const user = userEvent.setup();
  const host = fakeHost({ timers: [{ name: "Fry", seconds: 600 }] });
  show(host.api, <CookMode locale="en" recipeId={CHILI} make={null} />);
  await user.click(await screen.findByRole("checkbox", { name: "Got everything" }));
  await user.click(screen.getByRole("button", { name: "Start Fry, 10 min" }));
  // No room beside the steps here, so the strip names it and opens the list.
  await user.click(screen.getByRole("button", { name: /Fry: (10:00|9:5\d)/u }));
  const sheet = await screen.findByRole("dialog", { name: "Timers" });
  await user.click(within(sheet).getByRole("button", { name: "Pause Fry" }));
  expect(within(sheet).getByText("Paused")).toBeTruthy();
  await user.click(within(sheet).getByRole("button", { name: "Add 1 minute to Fry" }));
  expect(within(sheet).getByRole("timer").textContent).toMatch(/^(11:00|10:5\d)$/u);
  await user.click(within(sheet).getByRole("button", { name: "Remove the timer Fry" }));
  await user.click(within(sheet).getByRole("button", { name: "Undo" }));
  expect(within(sheet).getByRole("button", { name: "Resume Fry" })).toBeTruthy();

  cleanup();
  show(host.api, <CookMode locale="en" recipeId={CHILI} make={null} />);
  expect(await screen.findByRole("button", { name: /Fry, paused at/u })).toBeTruthy();
});
