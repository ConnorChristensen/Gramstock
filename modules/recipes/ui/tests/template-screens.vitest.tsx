// The template editor in a DOM, against a small in-memory stand-in for the APIs: each kind of part, what is said before
// anything is sent, and what a save sends (E12).
import { createORPCClient, ORPCError, type ClientContext, type ClientLink } from "@orpc/client";
import type { ContractRouterClient } from "@orpc/contract";
import { createTanstackQueryUtils } from "@orpc/tanstack-query";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { catalogContract } from "@gramstock/catalog-contract/routes";
import { recipesContract } from "@gramstock/recipes-contract/routes";
import { RecipesApiProvider, type RecipesApi } from "../src/api.tsx";
import { TemplateEditor } from "../src/template-editor.tsx";

afterEach(cleanup);

const uuid = (number: number) => `01900000-0000-7000-8000-${String(number).padStart(12, "0")}`;
const RICE = uuid(1);
const BASMATI = uuid(2);
const JASMINE = uuid(3);
const EGGS = uuid(4);
const SEEDS = uuid(5);
const SOY = uuid(6);
const SAUCE_DISH = uuid(7);
const GONE = uuid(8);
const BOWL = uuid(10);
const VERSION = "2026-12-21T09:00:00.000Z";
const made = { created_at: VERSION, updated_at: VERSION };

interface Call {
  readonly path: string;
  readonly input: Record<string, unknown>;
}

function product(id: string, name: string, options: { measure?: "g" | "ml"; dish?: boolean; archived?: boolean } = {}) {
  return {
    kind: "product",
    food: { id, name, measure: options.measure ?? "g", archived_at: options.archived === true ? VERSION : null, ...made },
    product: { food_id: id, brand: null, package_size: null, loose: true, prepared: options.dish === true, listed: true, ...made },
  };
}
const FOODS = [
  { kind: "category", food: { id: RICE, name: "Test Rice", measure: "g", archived_at: null, ...made } },
  product(BASMATI, "Test Basmati"),
  product(JASMINE, "Test Jasmine"),
  product(EGGS, "Test Eggs"),
  product(SEEDS, "Test Seeds"),
  product(SOY, "Test Soy", { measure: "ml" }),
  product(SAUCE_DISH, "Test Sauce", { dish: true }),
  product(GONE, "Test Gone", { archived: true }),
];

const partId = uuid(20);
const stored = (choice: string) => ({
  template: { id: BOWL, name: "Test Bowl", archived_at: null, ...made },
  parts: [
    { id: partId, template_id: BOWL, position: 0, kind: "category", category_id: RICE, name: null, min_count: 1, max_count: 1, amount_each: 80, instructions: "Cook it.", ...made, choices: [{ part_id: partId, food_id: choice, amount_each: null, ...made }] },
  ],
  deleted_food_ids: choice === GONE ? [GONE] : [],
  last_cooked_at: null,
});

function fakeHost(options: { choice?: string; refuse?: string; riceDeleted?: boolean } = {}) {
  const calls: Call[] = [];
  const link: ClientLink<ClientContext> = {
    call: (path, input) => {
      const name = path.join(".");
      const body: Record<string, unknown> = typeof input === "object" && input !== null ? Object.fromEntries(Object.entries(input)) : {};
      calls.push({ path: name, input: body });
      if (options.refuse === name) {
        return Promise.reject(new ORPCError("CONFLICT", { defined: true, status: 409, data: { code: "template_changed_since_read", template_id: BOWL, current_updated_at: VERSION } }));
      }
      switch (name) {
        case "listFoods":
          return Promise.resolve(FOODS.filter((view) => view.food.archived_at === null && !(options.riceDeleted === true && view.food.id === RICE)));
        case "getFoods": {
          const ids = Array.isArray(body["ids"]) ? body["ids"] : [];
          return Promise.resolve(FOODS.filter((view) => ids.includes(view.food.id)).map((view) => (options.riceDeleted === true && view.food.id === RICE ? { ...view, food: { ...view.food, archived_at: VERSION } } : view)));
        }
        case "browse":
          return Promise.resolve(FOODS.filter((view) => view.food.id === BASMATI || view.food.id === JASMINE));
        case "getTemplate":
          return Promise.resolve(structuredClone(stored(options.choice ?? BASMATI)));
        default:
          return Promise.resolve(name === "personSettings" ? { product_name_format: "{name}", updated_at: null } : stored(BASMATI));
      }
    },
  };
  const api: RecipesApi = {
    recipes: createTanstackQueryUtils(createORPCClient<ContractRouterClient<typeof recipesContract>>(link)),
    catalog: createTanstackQueryUtils(createORPCClient<ContractRouterClient<typeof catalogContract>>(link)),
  };
  const writes = () => calls.filter((call) => ["createTemplate", "updateTemplate", "archiveTemplate"].includes(call.path));
  return { api, writes };
}

function show(api: RecipesApi, templateId?: string) {
  const done: string[] = [];
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RecipesApiProvider api={api}>
        <TemplateEditor locale="en" templateId={templateId} onSaved={(id) => { done.push(id); }} onDeleted={() => { done.push("deleted"); }} />
      </RecipesApiProvider>
    </QueryClientProvider>,
  );
  return done;
}

const button = (name: string | RegExp) => screen.getByRole("button", { name });
const textbox = (name: string | RegExp) => screen.getByRole("textbox", { name });
const said = () => screen.getByRole("alert").textContent;

async function pick(user: ReturnType<typeof userEvent.setup>, box: string, option: RegExp) {
  // The list shows a few foods at a time, so the name is typed.
  await user.type(screen.getByRole("combobox", { name: box }), option.source);
  await user.click(screen.getByRole("option", { name: option }));
}

test("a new template says what is missing only once Save is pressed", async () => {
  const user = userEvent.setup();
  const host = fakeHost();
  show(host.api);
  const save = await screen.findByRole("button", { name: "Save" });
  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.getByText("Meals you already planned stay as they are.")).toBeTruthy();
  await user.click(save);
  expect(said()).toContain("2 things to put right before you can save");
  expect(said()).toContain("Name: type a name.");
  expect(said()).toContain("add at least one part.");
  expect(save).toHaveProperty("disabled", true);
  expect(screen.getByText("Can't save yet: 2 things to put right.")).toBeTruthy();
  expect(host.writes()).toEqual([]);
});

test("a part from a category offers what is directly inside it, and takes added foods and recipes", async () => {
  const user = userEvent.setup();
  const host = fakeHost();
  const done = show(host.api);
  await user.type(await screen.findByRole("textbox", { name: /^Name/u }), "Test Bowl");
  await user.click(button("From a category"));
  await pick(user, "Category", /Test Rice/u);
  const part = await screen.findByRole("group", { name: "Test Rice" });
  expect(await within(part).findByText("0 of 2")).toBeTruthy();

  await user.click(button("Save"));
  expect(said()).toContain("Test Rice: allow at least 1 food.");
  expect(said()).toContain("Test Rice: type the grams as a whole number above 0.");

  await user.click(within(part).getByRole("button", { name: "Tick all" }));
  expect(within(part).getByText("2 of 2")).toBeTruthy();
  await user.click(within(part).getByRole("button", { name: "Untick all" }));
  await user.click(within(part).getByRole("checkbox", { name: "Test Basmati" }));

  await user.click(within(part).getByRole("button", { name: "Add a product or recipe to Test Rice" }));
  await user.type(within(part).getByRole("combobox", { name: "Food" }), "Test");
  // What the category already holds, and the category itself, are not offered again.
  expect(screen.queryByRole("option", { name: /Test Jasmine/u })).toBeNull();
  expect(screen.queryByRole("option", { name: /Test Rice/u })).toBeNull();
  await user.click(screen.getByRole("option", { name: /Test Sauce/u }));
  await user.click(within(part).getByRole("button", { name: "Add a product or recipe to Test Rice" }));
  await pick(user, "Food", /Test Soy/u);
  expect(within(part).getByText("1 of 2, plus 1 recipe and 1 product")).toBeTruthy();
  // A food measured the other way changes what the amount is called.
  expect(within(part).getByText("Amount each")).toBeTruthy();
  await user.click(within(part).getByRole("button", { name: "Remove Test Soy" }));
  expect(within(part).getByText("Grams each")).toBeTruthy();

  const step = (name: string) => within(part).getByRole<HTMLButtonElement>("button", { name });
  const box = (name: string) => within(part).getByRole<HTMLInputElement>("textbox", { name });
  await user.type(textbox("Grams each"), "80");
  expect(within(part).getByText("Each bowl gets 1 of these.")).toBeTruthy();
  await user.click(step("Maximum for Test Rice, one more"));
  expect(within(part).getByText("Each bowl gets 1 to 2 of these.")).toBeTruthy();
  // The buttons go no higher than the foods allowed.
  expect(step("Maximum for Test Rice, one more").disabled).toBe(true);
  // A typed maximum may be higher; a minimum may not.
  await user.clear(box("Maximum for Test Rice"));
  await user.type(box("Maximum for Test Rice"), "3");
  expect(within(part).getByText("Each bowl gets 1 to 3 of these. Only 2 are allowed now.")).toBeTruthy();
  await user.clear(box("Minimum for Test Rice"));
  await user.type(box("Minimum for Test Rice"), "3");
  expect(within(part).getByText("Only 2 foods are allowed, so the minimum can’t be 3.")).toBeTruthy();
  await user.clear(box("Minimum for Test Rice"));
  await user.type(box("Minimum for Test Rice"), "0");
  expect(within(part).getByText("Each bowl gets up to 3 of these, or none. Only 2 are allowed now.")).toBeTruthy();
  await user.clear(box("Maximum for Test Rice"));
  await user.type(box("Maximum for Test Rice"), "2");
  await user.type(textbox("What to do with Test Rice"), "Cook it.");
  await user.click(button("Save"));

  await waitFor(() => { expect(done).toHaveLength(1); });
  expect(host.writes()).toMatchObject([
    { path: "createTemplate", input: { name: "Test Bowl", parts: [{ kind: "category", category_id: RICE, min_count: 0, max_count: 2, amount_each: 80, instructions: "Cook it.", choices: [{ food_id: BASMATI }, { food_id: SAUCE_DISH }] }] } },
  ]);
});

test("a part of one food is chosen once, in that food's unit", async () => {
  const user = userEvent.setup();
  const host = fakeHost();
  const done = show(host.api);
  await user.type(await screen.findByRole("textbox", { name: /^Name/u }), "Test Bowl");
  await user.click(button("One food"));
  await user.click(button("Save"));
  expect(said()).toContain("Part 1: choose a food.");

  await pick(user, "Food", /Test Soy/u);
  const part = screen.getByRole("group", { name: "Test Soy" });
  expect(within(part).getByText("Just this food, so there’s nothing to choose.")).toBeTruthy();
  expect(within(part).queryByRole("combobox")).toBeNull();
  expect(said()).toContain("Test Soy: type the millilitres as a whole number above 0.");
  await user.type(textbox("Millilitres each"), "1.5");
  expect(textbox("Millilitres each").getAttribute("aria-invalid")).toBe("true");
  await user.clear(textbox("Millilitres each"));
  await user.type(textbox("Millilitres each"), "15");
  await user.click(button("Save"));

  await waitFor(() => { expect(done).toHaveLength(1); });
  expect(host.writes()).toMatchObject([{ input: { parts: [{ kind: "one_food", food_id: SOY, amount_each: 15 }] } }]);
});

test("a part of several foods has a name and an amount on each", async () => {
  const user = userEvent.setup();
  const host = fakeHost();
  const done = show(host.api);
  await user.type(await screen.findByRole("textbox", { name: /^Name/u }), "Test Bowl");
  await user.click(button("Several foods"));
  await user.click(button("Save"));
  expect(said()).toContain("Part 1: type a name for the part.");
  expect(said()).toContain("Part 1: allow at least 1 food.");

  await user.type(textbox("Name of the part"), "Garnish");
  await pick(user, "Search any food to allow", /Test Seeds/u);
  await pick(user, "Search any food to allow", /Test Soy/u);
  await user.type(screen.getByRole("combobox", { name: "Search any food to allow" }), "Test Seeds");
  expect(screen.getByText("No food matches. Add it under Foods first.")).toBeTruthy();
  expect(said()).toContain("Garnish: type the grams for Test Seeds as a whole number above 0.");
  expect(said()).toContain("Garnish: type the millilitres for Test Soy as a whole number above 0.");
  expect(within(screen.getByRole("group", { name: "Garnish" })).getByText("Amount each")).toBeTruthy();

  await user.type(textbox("Grams of Test Seeds"), "5");
  await user.type(textbox("Millilitres of Test Soy"), "10");
  await user.click(button("Save"));

  await waitFor(() => { expect(done).toHaveLength(1); });
  expect(host.writes()).toMatchObject([
    { input: { parts: [{ kind: "several_foods", name: "Garnish", min_count: 1, max_count: 1, choices: [{ food_id: SEEDS, amount_each: 5 }, { food_id: SOY, amount_each: 10 }] }] } },
  ]);
});

test("a stored template opens as saved, and its parts move and go", async () => {
  const user = userEvent.setup();
  const host = fakeHost();
  const done = show(host.api, BOWL);
  expect(await screen.findByRole("heading", { name: "Edit Test Bowl" })).toBeTruthy();
  expect(await screen.findByRole("checkbox", { name: "Test Basmati" })).toHaveProperty("checked", true);
  expect(screen.getByRole("checkbox", { name: "Test Jasmine" })).toHaveProperty("checked", false);
  await user.click(button("One food"));
  await pick(user, "Food", /Test Eggs/u);
  await user.type(within(screen.getByRole("group", { name: "Test Eggs" })).getByRole("textbox", { name: "Grams each" }), "60");
  await user.click(button("Move Test Eggs up"));
  await user.click(button("Remove Test Rice"));
  await user.click(button("Save"));

  await waitFor(() => { expect(done).toEqual([BOWL]); });
  expect(host.writes()).toMatchObject([{ path: "updateTemplate", input: { id: BOWL, expected_updated_at: VERSION, parts: [{ kind: "one_food", food_id: EGGS, amount_each: 60 }] } }]);
});

test("a food deleted since is named at once and has to be taken out", async () => {
  const user = userEvent.setup();
  show(fakeHost({ choice: GONE }).api, BOWL);
  await waitFor(() => { expect(said()).toContain("Test Rice: Test Gone was deleted from the food list. Take it out of this part."); });
  await user.click(await screen.findByRole("button", { name: "Remove Test Gone" }));
  expect(screen.queryByRole("alert")).toBeNull();
});

test("a part whose category was deleted says so and can only be removed", async () => {
  const user = userEvent.setup();
  show(fakeHost({ riceDeleted: true }).api, BOWL);
  await waitFor(() => { expect(said()).toContain("Test Rice: Test Rice was deleted from the food list. Remove this part."); });
  expect(screen.queryByText("Loading…")).toBeNull();
  expect(screen.queryByRole("checkbox", { name: "Test Basmati" })).toBeNull();
  await user.click(button("Remove Test Rice"));
  expect(screen.queryByRole("alert")).toBeNull();
});

test("a save refused because someone else saved says so and keeps what was typed", async () => {
  const user = userEvent.setup();
  const done = show(fakeHost({ refuse: "updateTemplate" }).api, BOWL);
  const name = await screen.findByRole("textbox", { name: /^Name/u });
  await user.type(name, " two");
  await user.click(button("Save"));
  expect(await screen.findByText("Someone changed this template since you opened it. Reload and make your changes again.")).toBeTruthy();
  expect(name).toHaveProperty("value", "Test Bowl two");
  expect(done).toEqual([]);
});

test("deleting asks once", async () => {
  const user = userEvent.setup();
  const host = fakeHost();
  const done = show(host.api, BOWL);
  await user.click(await screen.findByRole("button", { name: "Delete template" }));
  await user.click(button("Keep it"));
  expect(host.writes()).toEqual([]);
  await user.click(button("Delete template"));
  await user.click(button("Yes, delete Test Bowl"));
  await waitFor(() => { expect(done).toEqual(["deleted"]); });
  expect(host.writes()).toMatchObject([{ path: "archiveTemplate", input: { id: BOWL } }]);
});
