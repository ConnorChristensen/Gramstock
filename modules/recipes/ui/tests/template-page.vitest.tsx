// A template's page in a DOM, against a small in-memory stand-in for the APIs: which foods it lists and what it says of each, the
// multiplier, the steps, and what it shows without an answer about stock (E12).
import { createORPCClient, ORPCError, type ClientContext, type ClientLink } from "@orpc/client";
import type { ContractRouterClient } from "@orpc/contract";
import { createTanstackQueryUtils } from "@orpc/tanstack-query";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { catalogContract } from "@gramstock/catalog-contract/routes";
import { recipesContract } from "@gramstock/recipes-contract/routes";
import { RecipesApiProvider, type RecipesApi } from "../src/api.tsx";
import { TemplatePage } from "../src/template-page.tsx";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const uuid = (number: number) => `01900000-0000-7000-8000-${String(number).padStart(12, "0")}`;
const BOWL = uuid(10);
const VERSION = "2026-03-01T09:00:00.000Z";
const made = { created_at: VERSION, updated_at: VERSION };
const [RICE, BASMATI, BROWN, WATER, SAUCE, SEEDS, OLD, EGGS, GONE, SOY, FROZEN] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 12].map(uuid);

const food = (id: string | undefined, name: string, measure = "g", archived = false) => ({
  kind: "product",
  food: { id, name, measure, archived_at: archived ? VERSION : null, ...made },
  product: { food_id: id, brand: null, package_size: null, loose: true, prepared: false, listed: true, ...made },
});
const FOODS = [
  { kind: "category", food: { id: RICE, name: "Test Rice", measure: "g", archived_at: null, ...made } },
  food(BASMATI, "Test Basmati"),
  food(BROWN, "Test Brown"),
  food(WATER, "Test Water", "ml"),
  food(SAUCE, "Test Sauce"),
  food(SEEDS, "Test Seeds"),
  food(OLD, "Test Old"),
  food(EGGS, "Test Eggs"),
  food(GONE, "Test Gone", "g", true),
  food(SOY, "Test Soy", "ml"),
  food(FROZEN, "Test Peas"),
];

const part = (id: number, kind: string, more: object, foods: readonly (readonly [string | undefined, number | null])[]) => ({
  id: uuid(id), template_id: BOWL, position: id - 20, kind, category_id: null, name: null, pick_count: 1, amount_each: null, optional: false, instructions: null, ...made, ...more,
  choices: foods.map(([food_id, amount_each]) => ({ part_id: uuid(id), food_id, amount_each, ...made })),
});
const PARTS = [
  part(20, "category", { category_id: RICE, amount_each: 80, instructions: "Cook the rice." }, [[BASMATI, null], [BROWN, null], [OLD, null], [GONE, null]]),
  part(21, "several_foods", { name: "Test Extras", pick_count: 3, optional: true }, [[WATER, 200], [SAUCE, 30], [SEEDS, 5], [FROZEN, 80], [SOY, 7]]),
  part(22, "one_food", { amount_each: 60, optional: true }, [[EGGS, null]]),
  part(23, "several_foods", { name: "Test Garnish" }, [[SOY, 7]]),
];

const EACH = new Map([[BASMATI, 80], [BROWN, 80], [OLD, 80], [WATER, 200], [SAUCE, 30], [SEEDS, 5], [FROZEN, 80], [SOY, 7], [EGGS, 60]]);
function stockAt(times: number) {
  const of = (food_id: string | undefined, in_stock: number | null, more: object = {}) => {
    const need = (EACH.get(food_id) ?? 0) * times;
    const enough = in_stock === null || in_stock >= need;
    return { food_id, need, in_stock, frozen: 0, relies_on: enough ? "fresh" : null, date: null, date_origin: null, past: null, missing: enough ? [] : [food_id], expired: null, ...more };
  };
  return {
    template_id: BOWL,
    today: "2026-03-01",
    missing: [...(times > 1.25 ? [uuid(20)] : []), uuid(23)],
    parts: [
      { id: uuid(20), foods: [of(BASMATI, 100, { date: "2026-03-08", date_origin: "default" }), of(BROWN, 79.9, { date: "2026-03-09", date_origin: "printed" }), of(OLD, 0, { expired: { amount: 500, date: "2025-12-20", date_origin: "printed" } })] },
      { id: uuid(21), foods: [of(WATER, null), of(SAUCE, 10, { relies_on: "fresh", missing: [] }), of(FROZEN, 500, { frozen: 500, relies_on: "frozen", expired: { amount: 50, date: "2026-02-20", date_origin: "default" } }), of(SEEDS, 90, { relies_on: "past_date", past: "overdue", date: "2026-02-27", date_origin: "printed" }), of(SOY, 0)] },
      { id: uuid(22), foods: [of(EGGS, 0)] },
      { id: uuid(23), foods: [of(SOY, 0)] },
    ],
  };
}

function open(options: { stock?: "none" | "fails"; archived?: boolean; missing?: boolean; id?: string } = {}) {
  const asked: unknown[] = [];
  const link: ClientLink<ClientContext> = {
    call: (path, input) => {
      const body: Record<string, unknown> = typeof input === "object" && input !== null ? Object.fromEntries(Object.entries(input)) : {};
      switch (path.join(".")) {
        case "getTemplate":
          return options.missing === true
            ? Promise.reject(new ORPCError("NOT_FOUND", { defined: true, status: 404, data: { code: "template_not_found", template_id: BOWL } }))
            : Promise.resolve({ template: { id: BOWL, name: "Test Bowl", archived_at: options.archived === true ? VERSION : null, ...made }, parts: PARTS, deleted_food_ids: [GONE], last_cooked_at: null });
        case "getFoods": {
          const ids = Array.isArray(body["ids"]) ? body["ids"] : [];
          return Promise.resolve(FOODS.filter((view) => ids.includes(view.food.id)));
        }
        case "checkTemplateStock":
          asked.push(body["times"]);
          return options.stock === "fails" ? Promise.reject(new Error("no answer")) : Promise.resolve(options.stock === "none" ? null : stockAt(Number(body["times"])));
        default:
          return Promise.resolve({ product_name_format: "{name}", updated_at: null });
      }
    },
  };
  const api: RecipesApi = {
    recipes: createTanstackQueryUtils(createORPCClient<ContractRouterClient<typeof recipesContract>>(link)),
    catalog: createTanstackQueryUtils(createORPCClient<ContractRouterClient<typeof catalogContract>>(link)),
  };
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RecipesApiProvider api={api}>
        <TemplatePage locale="en" templateId={options.id ?? BOWL} action={<a href="/elsewhere">{"Test action"}</a>} food={(id) => <p>{`Food ${id}`}</p>} stock={(id) => <p>{`Stock of ${id}`}</p>} />
      </RecipesApiProvider>
    </QueryClientProvider>,
  );
  return asked;
}

const rows = () => screen.getAllByRole("row").slice(1).map((row) => row.textContent);
const step = (number: number) => within(screen.getByRole("list", { name: `Ingredients of step ${String(number)}` })).getAllByRole("listitem").map((row) => row.textContent);
const times = () => screen.getByRole<HTMLInputElement>("textbox", { name: "Times the recipe" });

test("each part lists what the house has for it, and what to know of each food", async () => {
  open();
  expect(await screen.findByRole("heading", { level: 1, name: "Test Bowl" })).toBeTruthy();
  expect(screen.getByText("Filled from what’s in the house each time. Never cooked.")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Edit" }).getAttribute("href")).toBe(`/recipes/templates/${BOWL}/edit`);
  expect(screen.getByRole("link", { name: "Test action" })).toBeTruthy();
  await screen.findByText("1 to choose from");
  expect(rows()).toEqual([
    "Test Rice choose 11 to choose from",
    "Test BasmatiDate Mar 8, estimated80 g / 100 g",
    // Rounded, both would read 80 g; and its date is 8 days off.
    "Test Brown80 g / 79.9 g",
    "Test OldExpired Dec 20, 202580 g / 500 g",
    "Test Extras up to 3, optional4 to choose from",
    "Test Water200 mL / not stocked",
    "Test Saucethe rest can be made30 g / 10 g",
    "Test Peasin the freezer50 g expired Feb 20, estimated80 g / 500 g",
    "Test SeedsOverdue, best before Feb 27: check it5 g / 90 g",
    // A part of one food is its heading row, with nothing under it.
    "Test Eggs optional60 g / 0 g",
    "Test Garnish choose 1None in stock",
  ]);
  // Red only where the bowl can't do without it.
  expect(screen.getAllByText("None in stock").map((said) => said.className.includes("text-destructive"))).toEqual([true, false]);
});

test("the steps say what goes in, then what to do with it", async () => {
  open();
  await screen.findByText("1 to choose from");
  expect(step(1)).toEqual(["80 gTest Rice, choose 1"]);
  expect(screen.getByText("Cook the rice.")).toBeTruthy();
  expect(step(2)).toEqual(["Up to 3 of these, optional", "200 mLTest Water", "30 gTest Sauce", "80 gTest Peas", "5 gTest Seeds"]);
  expect(step(3)).toEqual(["60 gTest Eggs, optional"]);
  expect(step(4)).toEqual(["None in stock"]);
});

test("the multiplier is typed or stepped to a whole number, and everything follows", async () => {
  const user = userEvent.setup();
  const asked = open();
  await screen.findByText("1 to choose from");
  const [less, more] = [screen.getByRole<HTMLButtonElement>("button", { name: "Make less" }), screen.getByRole<HTMLButtonElement>("button", { name: "Make more" })];
  expect([times().value, less.disabled]).toEqual(["1", true]);
  await user.clear(times());
  // Nothing typed yet isn't a number: the amounts stay.
  expect(screen.getByRole("alert").textContent).toBe("Type a number above 0, such as 1.5.");
  expect(step(1)).toEqual(["80 gTest Rice, choose 1"]);
  await user.type(times(), "1,5");
  expect(screen.queryByRole("alert")).toBeNull();
  expect(step(1)).toEqual(["120 gTest Rice, choose 1"]);
  await waitFor(() => { expect(rows()[0]).toBe("Test Rice choose 1Not enough of any"); });
  expect(asked.at(-1)).toBe(1.5);
  await user.click(more);
  expect([times().value, step(1)[0]]).toEqual(["2", "160 gTest Rice, choose 1"]);
  await user.clear(times());
  await user.type(times(), "1.5");
  await user.click(less);
  expect(times().value).toBe("1");
  await user.clear(times());
  await user.type(times(), "0.5");
  expect([step(1)[0], less.disabled]).toEqual(["40 gTest Rice, choose 1", true]);
  await user.clear(times());
  await user.type(times(), "abc");
  expect(screen.getByRole("alert")).toBeTruthy();
  await user.tab();
  expect([times().value, screen.queryByRole("alert")]).toEqual(["0.5", null]);
});

test("a food opens beside the page, and what was set as the multiplier stays", async () => {
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: true, media: query, addEventListener: () => undefined, removeEventListener: () => undefined }));
  const user = userEvent.setup();
  open();
  await user.click(await screen.findByRole("button", { name: "Make more" }));
  await user.click(await within(screen.getByRole("table")).findByRole("button", { name: "Test Basmati" }));
  expect(within(screen.getByRole("complementary", { name: "Test Basmati" })).getByText(`Stock of ${String(BASMATI)}`)).toBeTruthy();
  expect(times().value).toBe("2");
  await user.click(screen.getByRole("button", { name: "Close the food" }));
  expect(document.activeElement?.textContent).toBe("Test Basmati");
});

test("without the stock module every food is listed with its amount alone", async () => {
  open({ stock: "none" });
  await waitFor(() => { expect(rows()).toHaveLength(13); });
  expect(rows().slice(0, 4)).toEqual(["Test Rice choose 1", "Test Basmati80 g", "Test Brown80 g", "Test Old80 g"]);
  expect(screen.getByRole("columnheader", { name: "Amount" })).toBeTruthy();
  expect(screen.queryByText("None in stock")).toBeNull();
  expect(step(4)).toEqual(["Choose 1 of these", "7 mLTest Soy"]);
});

test("stock that can't be checked says so and leaves the template to read", async () => {
  open({ stock: "fails" });
  expect((await screen.findByRole("alert")).textContent).toBe("The stock could not be checked.");
  expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  expect(rows()).toContain("Test Basmati80 g");
});

test.each([
  [{ missing: true }, "There is no such template."],
  [{ id: "nope" }, "There is no such template."],
  [{ archived: true }, "This template was deleted."],
])("a template that isn't there says why: %o", async (options, text) => {
  open(options);
  expect(await screen.findByText(text)).toBeTruthy();
  expect(screen.queryByRole("table")).toBeNull();
});
