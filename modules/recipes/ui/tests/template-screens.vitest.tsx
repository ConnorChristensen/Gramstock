// The template editor in a DOM, against a small in-memory stand-in for the APIs: groups, their rows and ticks, what the search
// says, what stops a save and what a save sends (E12).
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
const [VEGETABLES, BEANS, EDAMAME, GREEN, CARROT, RICE, SUSHI, SOY, SAUCE_DISH, GONE] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 11].map(uuid);
const BOWL = uuid(10);
const VERSION = "2026-12-21T09:00:00.000Z";
const made = { created_at: VERSION, updated_at: VERSION };

interface Call {
  readonly path: string;
  readonly input: Record<string, unknown>;
}

function category(id: string | undefined, name: string) {
  return { kind: "category", food: { id, name, measure: "g", archived_at: null, ...made } };
}
function product(id: string | undefined, name: string, options: { measure?: "g" | "ml"; dish?: boolean; archived?: boolean } = {}) {
  return {
    kind: "product",
    food: { id, name, measure: options.measure ?? "g", archived_at: options.archived === true ? VERSION : null, ...made },
    product: { food_id: id, brand: null, package_size: null, loose: true, prepared: options.dish === true, listed: true, ...made },
  };
}
const FOODS = [
  category(VEGETABLES, "Test Vegetables"),
  category(BEANS, "Test Beans"),
  category(EDAMAME, "Test Edamame"),
  category(GREEN, "Test Green beans"),
  product(CARROT, "Test Carrot"),
  category(RICE, "Test Rice"),
  product(SUSHI, "Test Sushi rice"),
  product(SOY, "Test Soy", { measure: "ml" }),
  product(SAUCE_DISH, "Test Sauce", { dish: true }),
  product(GONE, "Test Gone", { archived: true }),
];
const MEMBERS = [[VEGETABLES, BEANS], [VEGETABLES, CARROT], [BEANS, EDAMAME], [BEANS, GREEN], [RICE, SUSHI]].map(([category_id, member_id]) => ({ category_id, member_id, ...made }));

const partId = uuid(20);
const stored = (foodId: string | undefined) => ({
  template: { id: BOWL, name: "Test Bowl", type: "main", archived_at: null, ...made },
  parts: [
    { id: partId, template_id: BOWL, position: 0, name: null, min_count: 1, max_count: 1, instructions: "Cook it.", ...made, rows: [{ part_id: partId, food_id: foodId, position: 0, amount_each: 80, ticked: [], ...made }] },
  ],
  deleted_food_ids: foodId === GONE ? [GONE] : [],
  moved_foods: [],
  last_cooked_at: null,
});

function fakeHost(options: { food?: string | undefined; refuse?: string } = {}) {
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
          return Promise.resolve(FOODS.filter((view) => view.food.archived_at === null));
        case "listMemberships":
          return Promise.resolve(MEMBERS);
        case "getFoods": {
          const ids = Array.isArray(body["ids"]) ? body["ids"] : [];
          return Promise.resolve(FOODS.filter((view) => ids.includes(view.food.id)));
        }
        case "getTemplate":
          return Promise.resolve(structuredClone(stored(options.food ?? RICE)));
        default:
          return Promise.resolve(name === "personSettings" ? { product_name_format: "{name}", updated_at: null } : stored(RICE));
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

type User = ReturnType<typeof userEvent.setup>;
const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>("button", { name });
const textbox = (name: string | RegExp) => screen.getByRole<HTMLInputElement>("textbox", { name });
const group = (name: string) => screen.getByRole("group", { name });
const said = () => screen.getByRole("alert").textContent;
const search = (who: string) => screen.getByRole<HTMLInputElement>("combobox", { name: `Add a category, product or recipe to ${who}` });
const options = () => screen.getAllByRole("option").map((option) => option.textContent);

async function add(user: User, who: string, text: string, option: string) {
  await user.type(search(who), text);
  await user.click(screen.getByRole("option", { name: new RegExp(`^${option}`, "u") }));
}

test("a new template starts with one group, which isn't called wrong before anything is in it", async () => {
  const host = fakeHost();
  show(host.api);
  expect((await screen.findByRole<HTMLButtonElement>("button", { name: "Save" })).disabled).toBe(true);
  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.getByText("Can’t save yet: finish the new group, or remove it.")).toBeTruthy();
  expect(textbox("Name of the group").value).toBe("");
});

test("adding names the group, ticks everything and asks for the amount; ticks, rows and counts are sent", async () => {
  const user = userEvent.setup();
  const host = fakeHost();
  const done = show(host.api);
  await user.type(await screen.findByRole("textbox", { name: /^Name(?! of)/u }), "Test Bowl");
  await add(user, "the new group", "Test Veg", "Test Vegetables");
  const vegetables = within(group("Test Vegetables"));
  expect(textbox("Name of Test Vegetables").value).toBe("Test Vegetables");
  expect(document.activeElement).toBe(textbox("Grams of Test Vegetables"));
  expect(vegetables.getByText("Category, all foods")).toBeTruthy();
  expect(vegetables.getByText("2 of 2")).toBeTruthy();
  expect(said()).toContain("Test Vegetables: type the amount for Test Vegetables as a whole number above 0.");
  await user.type(textbox("Grams of Test Vegetables"), "80");
  expect(said()).toContain("Type: choose a type.");
  await user.click(button("Side"));
  expect(screen.queryByRole("alert")).toBeNull();

  // Unticked under its heading, it is searched for again as something to tick.
  await user.click(vegetables.getByRole("checkbox", { name: "Test Edamame" }));
  expect(vegetables.getByText("Category, 2 of 3 foods")).toBeTruthy();
  expect(vegetables.getByText("1 of 2")).toBeTruthy();
  await user.type(search("Test Vegetables"), "Edamame");
  expect(options()).toEqual(["Test EdamameTick it in Test Vegetables"]);
  await user.clear(search("Test Vegetables"));
  await user.click(vegetables.getByRole("button", { name: "Hide the foods in Test Vegetables" }));
  expect(vegetables.getByText("Category, 2 of 3 foods: Test Green beans, Test Carrot")).toBeTruthy();
  // Ticking it from the search opens the row again.
  await add(user, "Test Vegetables", "Edamame", "Test Edamame");
  expect(vegetables.getByRole<HTMLInputElement>("checkbox", { name: "Test Edamame" }).checked).toBe(true);
  await user.click(vegetables.getByRole("checkbox", { name: "Test Edamame" }));

  // A new row starts with the amount above it; a food in another unit keeps its own.
  await add(user, "Test Vegetables", "Test Soy", "Test Soy");
  expect(textbox("Millilitres of Test Soy").value).toBe("80");
  expect(vegetables.getByText("Amount each")).toBeTruthy();
  await add(user, "Test Vegetables", "Test Sauce", "Test Sauce");
  expect(vegetables.getByText("Recipe")).toBeTruthy();

  await user.type(search("Test Vegetables"), "Test Soy");
  expect(options()).toEqual(["Test SoyAlready added"]);
  await user.clear(search("Test Vegetables"));
  await user.type(search("Test Vegetables"), "nothing like it");
  expect(screen.getByText("Nothing matches. Add it under Foods or Recipes first.")).toBeTruthy();
  await user.clear(search("Test Vegetables"));

  // A new group has no maximum until one is added, and its boxes step from there.
  await user.click(button("Minimum for Test Vegetables, one more"));
  await user.click(button("Add a maximum for Test Vegetables"));
  await user.click(button("Maximum for Test Vegetables, one more"));
  await user.click(button("Maximum for Test Vegetables, one more"));
  await user.type(textbox("What to do with Test Vegetables"), "Chop.");
  await user.click(button("Save"));

  await waitFor(() => { expect(done).toHaveLength(1); });
  expect(host.writes()).toMatchObject([
    {
      path: "createTemplate",
      input: {
        name: "Test Bowl",
        type: "side",
        parts: [
          {
            name: "Test Vegetables",
            min_count: 1,
            max_count: 2,
            instructions: "Chop.",
            rows: [
              { food_id: VEGETABLES, amount_each: 80, ticked: [GREEN, CARROT] },
              { food_id: SOY, amount_each: 80, ticked: [] },
              { food_id: SAUCE_DISH, amount_each: 80, ticked: [] },
            ],
          },
        ],
      },
    },
  ]);
});

test("a stored template opens as saved, its groups move and go, and a second group takes the focus", async () => {
  const user = userEvent.setup();
  const host = fakeHost();
  const done = show(host.api, BOWL);
  expect(await screen.findByRole("heading", { name: "Edit Test Bowl" })).toBeTruthy();
  // Saved without a name of its own, it takes its food's; a category of products is one row.
  expect(textbox("Name of Test Rice").value).toBe("Test Rice");
  expect(screen.queryByRole("checkbox")).toBeNull();
  await user.click(button("Add a group"));
  expect(document.activeElement).toBe(textbox("Name of the group"));
  expect(button("Save").disabled).toBe(true);
  await add(user, "the new group", "Test Carrot", "Test Carrot");
  await user.type(textbox("Grams of Test Carrot"), "60");
  expect(button("Add a maximum for Test Carrot")).toBeTruthy();
  await user.click(button("Move Test Carrot up"));
  await user.click(button("Remove Test Rice"));
  await user.click(button("Save"));

  await waitFor(() => { expect(done).toEqual([BOWL]); });
  expect(host.writes()).toMatchObject([{ path: "updateTemplate", input: { id: BOWL, expected_updated_at: VERSION, parts: [{ name: "Test Carrot", min_count: 0, max_count: null, rows: [{ food_id: CARROT, amount_each: 60 }] }] } }]);
});

test("a food deleted since is named at once and has to be taken out", async () => {
  const user = userEvent.setup();
  show(fakeHost({ food: GONE }).api, BOWL);
  await waitFor(() => { expect(said()).toContain("Test Gone: Test Gone was deleted from the food list. Take it out of this group."); });
  await user.click(button("Remove Test Gone from Test Gone"));
  expect(said()).toContain("Test Gone: add at least one category, product or recipe.");
});

test("a save refused because someone else saved says so and keeps what was typed", async () => {
  const user = userEvent.setup();
  const done = show(fakeHost({ refuse: "updateTemplate" }).api, BOWL);
  const name = await screen.findByRole("textbox", { name: /^Name(?! of)/u });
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
