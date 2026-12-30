// The food form in a DOM, against a small in-memory stand-in for the APIs: what it asks for, what it checks before sending, and the
// writes a save makes, in order.
import { createORPCClient, ORPCError, type ClientContext, type ClientLink } from "@orpc/client";
import type { ContractRouterClient } from "@orpc/contract";
import { createTanstackQueryUtils } from "@orpc/tanstack-query";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { catalogContract } from "@gramstock/catalog-contract/routes";
import { nutritionContract } from "@gramstock/nutrition-contract/routes";
import { stockContract } from "@gramstock/stock-contract/routes";
import { CatalogApiProvider, type CatalogApi } from "../src/api.tsx";
import { FoodForm } from "../src/food-form.tsx";
import { FoodFromBarcode } from "../src/food-from-barcode.tsx";
import type { BarcodeLookup } from "@gramstock/shared/barcode-lookup";
import type { FoodSearch } from "@gramstock/shared/food-lookup";
import type { Locale } from "../src/messages.ts";

afterEach(cleanup);

const MILK = "01900000-0000-7000-8000-000000000001";
const DAIRY = "01900000-0000-7000-8000-000000000004";
const OTHER_MILK = "01900000-0000-7000-8000-000000000005";
const CODES = ["energy_kcal", "protein", "fat", "carbohydrate", "sugars", "fibre", "saturated_fat", "salt"];
const VERSION = "2026-12-21T09:00:00.000Z";

interface Call {
  readonly path: string;
  readonly input: Record<string, unknown>;
}

interface Options {
  /** Names that findDuplicates answers with. */
  readonly duplicates?: readonly string[];
  /** findDuplicates also answers with a category of this name. */
  readonly sameNameCategory?: string;
  /** A call that is refused once, by its name, with this code. */
  readonly refuseOnce?: { readonly path: string; readonly code: string };
  readonly stock?: boolean;
  /** The food is a recipe's dish. */
  readonly dish?: boolean;
  /** The food opened is a category, not a product. */
  readonly category?: boolean;
  /** B20: that category is a special one. */
  readonly special?: "fruit" | "vegetable";
  /** The name the catalog has a product under already (B15): asked with it, it answers with the milk. */
  readonly have?: string;
  /** Packaged products that `findDuplicates` answers with. */
  readonly similar?: readonly { readonly name: string; readonly package_size: number }[];
  /** The household's shelf lives. */
  readonly shelfLives?: readonly Record<string, unknown>[];
  /** C2a: what `likeProducts` answers, and what most of those products picked. */
  readonly like?: { readonly alike?: readonly string[]; readonly members?: readonly string[]; readonly picked: string };
  /** A category above "Test Dairy". */
  readonly aboveDairy?: string;
  /** More categories in the food list, by name. */
  readonly moreCategories?: readonly string[];
  /** The density "Test Dairy" gives the milk. */
  readonly inherited?: number;
  /** The category's minimum in stock. */
  readonly minimum?: number;
  /** Nutrition is installed, with the person's switch like this and the milk's values as given. */
  readonly nutrition?: { readonly tracking: boolean; readonly values?: readonly { readonly code: string; readonly per_100: number; readonly source: string }[] };
  /** What the categories above the food give it (B5b), and a category's basis. */
  readonly defaults?: Record<string, unknown>;
  readonly basis?: Record<string, unknown>;
  /** The shell offers a search of USDA's foods, answering with this. */
  readonly foodSearch?: FoodSearch;
}

function bodyOf(input: unknown): Record<string, unknown> {
  return typeof input === "object" && input !== null ? Object.fromEntries(Object.entries(input)) : {};
}

function fakeHost(options: Options = {}) {
  const calls: Call[] = [];
  // The milk has two barcodes, the one added first first; the form shows only that one (B3).
  let refused = false;
  const milk = { kind: "product", food: { id: MILK, name: "Test Milk 1 L", measure: "ml", density_g_per_ml: null, special: null, archived_at: null, created_at: VERSION, updated_at: VERSION }, product: { food_id: MILK, brand: "Test Dairy Co", package_size: 1000, loose: false, prepared: options.dish === true, listed: true, created_at: VERSION, updated_at: VERSION } };
  const link: ClientLink<ClientContext> = {
    call: (path, input) => {
      const name = path.join(".");
      const body = bodyOf(input);
      calls.push({ path: name, input: body });
      if (options.refuseOnce?.path === name && !refused) {
        refused = true;
        return Promise.reject(new ORPCError("REFUSED", { defined: true, status: 422, data: { code: options.refuseOnce.code, barcode: "40000001", product_id: MILK, food_id: MILK, current_updated_at: VERSION } }));
      }
      switch (name) {
        case "getSettings":
          return Promise.resolve({ tracking: options.nutrition?.tracking === true, energy_unit: "kcal", energy_unit_is_default: true, updated_at: null });
        case "getFoodNutrition":
          return Promise.resolve({ food_id: MILK, per: "ml", values: Object.fromEntries(CODES.map((code) => [code, { status: "known", range: { min: 43, avg: 43, max: 43 } }])), basis: options.basis ?? { kind: "product" }, accuracy: {} });
        case "getFoodDefaults":
          return Promise.resolve({ values: [], from: [], conflicts: [], other_measure: [], ...options.defaults });
        case "getFoodValues":
          return Promise.resolve({ food_id: MILK, values: options.nutrition?.values ?? [], updated_at: options.nutrition?.values === undefined ? null : VERSION });
        case "listFoods":
          return Promise.resolve([
            ...(options.moreCategories ?? []).map((category, index) => ({ kind: "category", food: { id: `01900000-0000-7000-8000-0000000001${String(index).padStart(2, "0")}`, name: category, measure: "ml" } })),
            { kind: "category", food: { id: DAIRY, name: "Test Dairy", measure: "ml" } },
            { kind: "category", food: { id: OTHER_MILK, name: "Test Milk drinks", measure: "ml" } },
            milk,
          ]);
        case "densities":
          return Promise.resolve(options.inherited === undefined ? [] : [{ kind: "inherited", food_id: MILK, density: options.inherited, from: DAIRY }]);
        case "findDuplicates":
          return Promise.resolve([
            ...(options.similar ?? []).map((match) => ({ kind: "product", food: { id: OTHER_MILK, name: match.name, measure: "g" }, product: { brand: null, package_size: match.package_size, loose: false } })),
            ...(options.duplicates ?? []).map((duplicate) => ({ kind: "product", food: { id: MILK, name: duplicate, measure: "ml" }, product: { brand: null, package_size: null } })),
            ...(options.sameNameCategory === undefined ? [] : [{ kind: "category", food: { id: DAIRY, name: options.sameNameCategory, measure: "ml", updated_at: VERSION } }]),
          ]);
        case "createFood":
          return Promise.resolve({ kind: body["kind"], food: { id: body["id"], name: body["name"], measure: body["measure"], updated_at: VERSION }, product: {} });
        case "getFood":
          // A copy, as a response over the network is: the screen's earlier read must not change when the stand-in does.
          return Promise.resolve(structuredClone(options.category === true ? { kind: "category", food: { ...milk.food, special: options.special ?? null } } : milk));
        case "updateFood":
          return Promise.resolve({ ...milk, food: { ...milk.food, name: body["name"], updated_at: "2026-12-21T09:30:00.000Z" } });
        case "parents":
          if (body["id"] === DAIRY && options.aboveDairy !== undefined) {
            return Promise.resolve([{ kind: "category", food: { id: OTHER_MILK, name: options.aboveDairy, measure: "ml", updated_at: VERSION } }]);
          }
          return Promise.resolve(body["id"] === MILK ? [{ kind: "category", food: { id: DAIRY, name: "Test Dairy", measure: "ml", updated_at: VERSION } }] : []);
        case "browse":
          return Promise.resolve([]);
        case "listBarcodes":
          return Promise.resolve([{ barcode: "40000001", product_id: MILK }, { barcode: "40000002", product_id: MILK }]);
        case "findSameProduct":
          return Promise.resolve(body["name"] === options.have ? milk : null);
        case "findByBarcode":
          return Promise.resolve(body["barcode"] === "40000009" ? { barcode: { barcode: "40000009", product_id: MILK }, product: milk } : null);
        case "effectiveShelfLife":
          return Promise.resolve({ food_id: MILK, pick: "ask", shelf_life: null, date_type: "best_before", updated_at: VERSION });
        case "likeProducts":
          return Promise.resolve({
            alike: options.like?.alike ?? [],
            members: (options.like?.members ?? []).map((food_id) => ({ food_id, category_id: DAIRY })),
          });
        case "mostPickedShelfLife":
          return Promise.resolve({ picked: options.like === undefined ? null : { shelf_life_id: options.like.picked, product_ids: body["product_ids"] } });
        case "listShelfLives":
          return Promise.resolve(options.shelfLives ?? []);
        case "available":
          return Promise.resolve({ status: "stocked", food_id: MILK, measure: "ml", amount: 0, packages: 0, probably_empty: 0, left_out: [] });
        case "keepStocked":
          return Promise.resolve({ food_id: MILK, min_amount: options.minimum ?? null, updated_at: options.minimum === undefined ? null : VERSION });
        case "setKeepStocked":
          return Promise.resolve({ ...body, updated_at: "2026-12-21T09:50:00.000Z" });
        case "setFoodShelfLife":
          return Promise.resolve({ ...body, updated_at: "2026-12-21T09:45:00.000Z" });
        default:
          return Promise.resolve(null);
      }
    },
  };
  const catalog = createTanstackQueryUtils(createORPCClient<ContractRouterClient<typeof catalogContract>>(link));
  const stock = createTanstackQueryUtils(createORPCClient<ContractRouterClient<typeof stockContract>>(link));
  const { foodSearch } = options;
  const searched: string[] = [];
  const api: CatalogApi = {
    catalog,
    stock: options.stock === false ? null : stock,
    nutrition: options.nutrition === undefined ? null : createTanstackQueryUtils(createORPCClient<ContractRouterClient<typeof nutritionContract>>(link)),
    ...(foodSearch === undefined ? {} : { foodSearch: (text: string) => { searched.push(text); return Promise.resolve(foodSearch); } }),
  };
  /** Someone else renames the milk on another phone: later reads of it show a newer version. */
  const changeElsewhere = () => {
    milk.food.name = "Test Milk 1 L Organic";
    milk.food.updated_at = "2026-12-21T10:00:00.000Z";
  };
  return { api, calls, searched, changeElsewhere, names: () => calls.map((call) => call.path).filter((path) => !["personSettings", "listFoods", "findDuplicates", "getFood", "parents", "browse", "listBarcodes", "findByBarcode", "findSameProduct", "effectiveShelfLife", "listShelfLives", "likeProducts", "mostPickedShelfLife", "keepStocked", "available", "densities", "getSettings", "getFoodValues", "getFoodDefaults"].includes(path)) };
}

function show(api: CatalogApi, locale: Locale, foodId?: string, queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })) {
  render(
    <QueryClientProvider client={queryClient}>
      <CatalogApiProvider api={api}>{foodId === undefined ? <FoodForm locale={locale} /> : <FoodForm locale={locale} foodId={foodId} />}</CatalogApiProvider>
    </QueryClientProvider>,
  );
  return queryClient;
}

/** An element a query found, or a failure that says there was none. */
function present(element: HTMLElement | undefined): HTMLElement {
  if (element === undefined) {
    throw new Error("the form has fewer name boxes than expected");
  }
  return element;
}

/** Saving waits for the check for look-alike names (B15) to answer, so the button is pressed once it is ready. */
async function pressSave(user: ReturnType<typeof userEvent.setup>, name = "Save food") {
  await waitFor(() => { expect(screen.getByRole("button", { name })).toHaveProperty("disabled", false); });
  await user.click(screen.getByRole("button", { name }));
}

test("creates a product with a category made in place, a barcode and a date to ask for, in one go and in order", async () => {
  const user = userEvent.setup();
  const { api, calls, names } = fakeHost();
  show(api, "en");
  await user.type(await screen.findByLabelText(/^Name/), "Test Yoghurt 500 g");
  await user.click(screen.getByRole("radio", { name: /Grams/ }));
  await user.type(screen.getByLabelText(/^Package size/), "500");
  await user.type(screen.getByLabelText("Barcode"), "50000001");
  expect(screen.getByText("Scanning it adds 500 g to stock.")).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Use by" }));
  // The plus on top of the food's card adds a card above it; a category is made by typing its name in that card.
  await user.click(screen.getByRole("button", { name: "Add a category above Test Yoghurt 500 g" }));
  await user.type(screen.getByLabelText("Add to a category"), "Test Cultured");
  await user.click(await screen.findByRole("button", { name: "Create the category “Test Cultured”" }));
  expect(screen.getByText("New")).toBeTruthy();
  expect(screen.getAllByLabelText(/^Name/)).toHaveLength(2);
  await pressSave(user);

  expect(await screen.findByText("Test Yoghurt 500 g was saved.")).toBeTruthy();
  expect(names()).toEqual(["createFood", "createFood", "addMembership", "setBarcode", "setFoodShelfLife"]);
  const creates = calls.filter((call) => call.path === "createFood");
  expect(creates[0]?.input).toMatchObject({ kind: "product", name: "Test Yoghurt 500 g", measure: "g", package_size: 500, loose: false, brand: null, parents: [] });
  expect(creates[1]?.input).toMatchObject({ kind: "category", name: "Test Cultured", measure: "g" });
  expect(calls.find((call) => call.path === "addMembership")?.input).toEqual({ category_id: creates[1]?.input["id"], member_id: creates[0]?.input["id"] });
  const barcode = calls.find((call) => call.path === "setBarcode")?.input;
  expect(barcode).toEqual({ barcode: "50000001", product_id: creates[0]?.input["id"] });
  expect(calls.find((call) => call.path === "setFoodShelfLife")?.input).toEqual({ food_id: creates[0]?.input["id"], expected_updated_at: null, pick: { kind: "ask", date_type: "use_by" } });
});

test("a category can be made with the name of a product, such as the one it is made for", async () => {
  const user = userEvent.setup();
  const { api, calls } = fakeHost();
  show(api, "en", MILK);
  await user.click(await screen.findByRole("button", { name: "Add a category above Test Milk 1 L" }));
  await user.type(screen.getByLabelText("Add to a category"), "test milk 1 l");
  await user.click(await screen.findByRole("button", { name: "Create the category “test milk 1 l”" }));
  await pressSave(user, "Save changes");
  await waitFor(() => { expect(calls.some((call) => call.path === "addMembership")).toBe(true); });
  expect(calls.find((call) => call.path === "createFood")?.input).toMatchObject({ kind: "category", name: "test milk 1 l" });
});

test("a food of exactly the name typed is listed first, however many others hold it", async () => {
  const user = userEvent.setup();
  const others = ["Apple", "Chilli", "Fish", "Oyster", "Pasta", "Plum", "Soy"].map((kind) => `Test ${kind} sauce`);
  const { api } = fakeHost({ moreCategories: [...others, "Sauce"] });
  show(api, "en", MILK);
  await user.click(await screen.findByRole("button", { name: "Add a category above Test Milk 1 L" }));
  await user.type(screen.getByLabelText("Add to a category"), "sauce");
  const results = within(await screen.findByRole("list")).getAllByRole("button");
  expect(results[0]?.textContent).toBe("Sauce");
  expect(results[1]?.textContent).toBe("Test Apple sauce");
});

test("a category's plus underneath adds a food inside it: an existing one, or a new product with its size", async () => {
  const user = userEvent.setup();
  const { api, calls, names } = fakeHost();
  show(api, "en");
  await user.click(await screen.findByRole("radio", { name: /^Category/ }));
  await user.type(screen.getByLabelText(/^Name/), "Test Pasta");
  await user.click(screen.getByRole("button", { name: "Add a food inside Test Pasta" }));
  await user.type(screen.getByLabelText("Add a food inside"), "Test Penne");
  await user.click(await screen.findByRole("button", { name: "Create the product “Test Penne”" }));
  await user.type(screen.getByLabelText(/^Package size/), "500");
  // A second card inside it takes a food that exists.
  await user.click(screen.getByRole("button", { name: "Add a food inside Test Pasta" }));
  await user.type(screen.getByLabelText("Add a food inside"), "Test Milk");
  await user.click(await screen.findByRole("button", { name: /Test Milk 1 L/ }));
  await pressSave(user);
  expect(await screen.findByText("Test Pasta was saved.")).toBeTruthy();
  expect(names()).toEqual(["createFood", "createFood", "addMembership", "addMembership"]);
  const creates = calls.filter((call) => call.path === "createFood");
  expect(creates[0]?.input).toMatchObject({ kind: "category", name: "Test Pasta" });
  expect(creates[1]?.input).toMatchObject({ kind: "product", name: "Test Penne", package_size: 500, loose: false });
  const joins = calls.filter((call) => call.path === "addMembership").map((call) => call.input);
  expect(joins).toContainEqual({ category_id: creates[0]?.input["id"], member_id: creates[1]?.input["id"] });
  expect(joins).toContainEqual({ category_id: creates[0]?.input["id"], member_id: MILK });
});

test("a product's plus underneath is greyed out and says why when hovered", async () => {
  const user = userEvent.setup();
  const { api } = fakeHost();
  show(api, "en");
  await user.type(await screen.findByLabelText(/^Name/), "Test Rice");
  const plus = screen.getByRole("button", { name: "Add a food inside Test Rice" });
  expect(plus.getAttribute("aria-disabled")).toBe("true");
  expect(plus.parentElement?.getAttribute("title")).toBe("A product can't contain other foods. Only a category can.");
  await user.click(plus);
  expect(screen.queryByLabelText("Add a food inside")).toBeNull();
});

test("an empty card must be filled or removed before saving", async () => {
  const user = userEvent.setup();
  const { api, names } = fakeHost();
  show(api, "en");
  await user.type(await screen.findByLabelText(/^Name/), "Test Salt");
  await user.type(screen.getByLabelText(/^Package size/), "100");
  await user.click(screen.getByRole("button", { name: "Add a category above Test Salt" }));
  expect(screen.getByText("Choose a food here, or remove this card.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Save food" })).toHaveProperty("disabled", true);
  expect(names()).toEqual([]);
  await user.click(screen.getByRole("button", { name: "Remove the card of this food" }));
  await pressSave(user);
  expect(await screen.findByText("Test Salt was saved.")).toBeTruthy();
});

test("values for this product only are sent as typed, in their units (C2)", async () => {
  const user = userEvent.setup();
  const { api, calls } = fakeHost();
  show(api, "en");
  await user.type(await screen.findByLabelText(/^Name/), "Test Flour 1 kg");
  await user.type(screen.getByLabelText(/^Package size/), "1000");
  await user.click(screen.getByRole("radio", { name: "Set values for this product only" }));
  const save = screen.getByRole("button", { name: "Save food" });
  expect(screen.getByText("Fill in at least one, or choose “Never expires”.")).toBeTruthy();
  expect(save).toHaveProperty("disabled", true);
  await user.type(screen.getByLabelText("Sealed"), "0");
  expect(screen.getByText("Type a whole number above 0, such as 6.")).toBeTruthy();
  await user.clear(screen.getByLabelText("Sealed"));
  await user.type(screen.getByLabelText("Sealed"), "6");
  await user.type(screen.getByLabelText("Opened"), "2");
  await user.click(within(screen.getByRole("group", { name: "Unit of Opened" })).getByRole("button", { name: "years" }));
  await pressSave(user);
  expect(await screen.findByText("Test Flour 1 kg was saved.")).toBeTruthy();
  expect(calls.find((call) => call.path === "setFoodShelfLife")?.input["pick"]).toMatchObject({ kind: "own", values: { date_type: "best_before", sealed: { amount: 6, unit: "month" }, opened: { amount: 2, unit: "year" }, frozen: null } });
});

test("a shelf life is picked from the household's, and Save waits for the choice (C2)", async () => {
  const user = userEvent.setup();
  const cans = { id: OTHER_MILK, name: "Test Canned goods", only_for: null, date_type: "best_before", sealed_days: 720, opened_days: 3, frozen_days: null, thawed_days: null, sealed_unit: "month", opened_unit: "day", frozen_unit: null, thawed_unit: null, usually_frozen: false, created_at: VERSION, updated_at: VERSION, products: [] };
  const { api, calls } = fakeHost({ shelfLives: [cans] });
  show(api, "en");
  await user.type(await screen.findByLabelText(/^Name/), "Test Beans");
  await user.type(screen.getByLabelText(/^Package size/), "400");
  await user.click(screen.getByRole("radio", { name: "Use a shelf life" }));
  expect(screen.getByRole("button", { name: "Save food" })).toHaveProperty("disabled", true);
  await user.click(screen.getByRole("combobox", { name: "Shelf life" }));
  await user.click(await screen.findByRole("option", { name: /Test Canned goods/ }));
  await pressSave(user);
  expect(await screen.findByText("Test Beans was saved.")).toBeTruthy();
  expect(calls.find((call) => call.path === "setFoodShelfLife")?.input["pick"]).toEqual({ kind: "shelf_life", shelf_life_id: OTHER_MILK });
});

test("Save is off while something is missing or wrong, and nothing is sent", async () => {
  const user = userEvent.setup();
  const { api, names } = fakeHost();
  show(api, "en");
  const save = await screen.findByRole("button", { name: "Save food" });
  expect(save).toHaveProperty("disabled", true);
  await user.type(screen.getByLabelText(/^Name/), "Test Salt{Enter}");
  await user.type(screen.getByLabelText(/^Package size/), "a lot{Enter}");
  expect(screen.getByText("Type an amount above zero, such as 250.")).toBeTruthy();
  expect(save).toHaveProperty("disabled", true);
  expect(names()).toEqual([]);
  await user.clear(screen.getByLabelText(/^Package size/));
  await user.type(screen.getByLabelText(/^Package size/), "500");
  await waitFor(() => { expect(save).toHaveProperty("disabled", false); });
});

test("a product there is already is said while it is typed, with a way to it, and Save is off (B15)", async () => {
  const user = userEvent.setup();
  const { api, calls, names } = fakeHost({ have: "Test Bar", duplicates: ["Test Bar"] });
  show(api, "en");
  await user.type(await screen.findByLabelText(/^Name/), "Test Bar");
  await user.type(screen.getByLabelText(/^Package size/), "100");
  expect(await screen.findByText("You already have this product")).toBeTruthy();
  expect(screen.getByRole("link", { name: /^Open Test Milk 1 L/ }).getAttribute("href")).toBe(`/foods/${MILK}`);
  expect(screen.getByText("Can’t save yet: you already have this product.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Save food" })).toHaveProperty("disabled", true);
  expect(calls.findLast((call) => call.path === "findSameProduct")?.input).toMatchObject({ name: "Test Bar", measure: "g", brand: null, package_size: 100, loose: false });
  expect(names()).toEqual([]);
  await user.type(screen.getByLabelText(/^Name/), " 2");
  await waitFor(() => { expect(screen.queryByText("You already have this product")).toBeNull(); });
});

test("a product made in a card that there is already says so on the card (B15)", async () => {
  const user = userEvent.setup();
  const { api } = fakeHost({ have: "Test Penne" });
  show(api, "en");
  await user.click(await screen.findByRole("radio", { name: /^Category/ }));
  await user.type(screen.getByLabelText(/^Name/), "Test Pasta");
  await user.click(screen.getByRole("button", { name: "Add a food inside Test Pasta" }));
  await user.type(screen.getByLabelText("Add a food inside"), "Test Penne");
  await user.click(await screen.findByRole("button", { name: "Create the product “Test Penne”" }));
  await user.type(screen.getByLabelText(/^Package size/), "500");
  expect(await screen.findByText(/^You already have this product\./)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Save food" })).toHaveProperty("disabled", true);
});

test("a similar name in another size is not warned about (B3, B15)", async () => {
  const user = userEvent.setup();
  const { api } = fakeHost({ similar: [{ name: "Test Bar", package_size: 100 }] });
  show(api, "en");
  await user.type(await screen.findByLabelText(/^Name/), "Test Bar");
  expect(await screen.findByText("Foods like this already exist")).toBeTruthy();
  await user.type(screen.getByLabelText(/^Package size/), "200");
  expect(screen.queryByText("Foods like this already exist")).toBeNull();
});

test("a loose product has no brand or size, and a scan of its barcode asks how much", async () => {
  const user = userEvent.setup();
  const { api, calls } = fakeHost({ stock: false });
  show(api, "en");
  await user.type(await screen.findByLabelText(/^Name/), "Test Loose Rice");
  await user.click(screen.getByRole("checkbox", { name: /Loose/ }));
  expect(screen.queryByLabelText(/^Brand/)).toBeNull();
  expect(screen.queryByLabelText(/^Package size/)).toBeNull();
  await user.type(screen.getByLabelText("Barcode"), "60000001");
  await pressSave(user);
  expect(await screen.findByText("Test Loose Rice was saved.")).toBeTruthy();
  expect(calls.find((call) => call.path === "createFood")?.input).toMatchObject({ loose: true, brand: null, package_size: null });
  expect(calls.find((call) => call.path === "setBarcode")?.input).toEqual({ barcode: "60000001", product_id: calls.find((call) => call.path === "createFood")?.input["id"] });
});

test("without the stock module there is nothing about dates or stock on the form", async () => {
  const { api } = fakeHost({ stock: false });
  show(api, "en");
  expect(await screen.findByLabelText(/^Name/)).toBeTruthy();
  expect(screen.queryByText("Dates")).toBeNull();
  expect(screen.queryByText(/^Never kept in stock/u)).toBeNull();
});

test("shows foods that look the same and saves only after being told this one is different", async () => {
  const user = userEvent.setup();
  const { api, names } = fakeHost({ duplicates: ["Test Milk 1 L"] });
  show(api, "en");
  await user.type(await screen.findByLabelText(/^Name/), "Milk Test 1 L");
  expect(await screen.findByText("Foods like this already exist")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Open Test Milk 1 L" }).getAttribute("href")).toBe(`/foods/${MILK}`);
  await user.type(screen.getByLabelText(/^Package size/), "1000");
  expect(screen.getByText("Can’t save yet: answer the question about the name.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Save food" })).toHaveProperty("disabled", true);
  expect(names()).toEqual([]);
  await user.click(screen.getByRole("checkbox", { name: "This food is different" }));
  await pressSave(user);
  expect(await screen.findByText("Milk Test 1 L was saved.")).toBeTruthy();
  expect(names()[0]).toBe("createFood");
});

test("a category with a new product's name is offered, and saving waits for an answer (B15)", async () => {
  const user = userEvent.setup();
  const { api, calls, names } = fakeHost({ sameNameCategory: "Test Sprouts" });
  show(api, "en");
  await user.type(await screen.findByLabelText(/^Name/), "Test Sprouts");
  expect(await screen.findByText("There is a category called “Test Sprouts”")).toBeTruthy();
  expect(screen.queryByText("Foods like this already exist")).toBeNull();
  await user.type(screen.getByLabelText(/^Package size/), "500");
  expect(screen.getByText("Can’t save yet: answer the question about the name.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Save food" })).toHaveProperty("disabled", true);
  expect(names()).toEqual([]);
  await user.click(screen.getByRole("radio", { name: "Add it to this category" }));
  await pressSave(user);
  expect(await screen.findByText("Test Sprouts was saved.")).toBeTruthy();
  expect(names()).toEqual(["createFood", "addMembership"]);
  expect(calls.find((call) => call.path === "addMembership")?.input["category_id"]).toBe(DAIRY);
});

test("a product kept out of the category with its name is saved on its own, also after first saying yes (B15)", async () => {
  const user = userEvent.setup();
  const { api, names } = fakeHost({ sameNameCategory: "Test Sprouts" });
  show(api, "en");
  await user.type(await screen.findByLabelText(/^Name/), "Test Sprouts");
  await user.click(await screen.findByRole("radio", { name: "Add it to this category" }));
  await user.click(screen.getByRole("radio", { name: "Don’t add it" }));
  await user.type(screen.getByLabelText(/^Package size/), "500");
  await pressSave(user);
  expect(await screen.findByText("Test Sprouts was saved.")).toBeTruthy();
  expect(names()).toEqual(["createFood"]);
});

test("when a later write is refused the form stays open, and saving again sends the same food without adding it twice", async () => {
  const user = userEvent.setup();
  const { api, calls, names } = fakeHost({ refuseOnce: { path: "setBarcode", code: "barcode_taken" } });
  show(api, "en");
  await user.type(await screen.findByLabelText(/^Name/), "Test Tea 100 g");
  await user.type(screen.getByLabelText(/^Package size/), "100");
  await user.type(screen.getByLabelText("Barcode"), "40000001");
  await pressSave(user);
  expect(await screen.findByText("The barcode 40000001 already belongs to another product.")).toBeTruthy();
  expect(screen.getByText(/The food itself is saved/)).toBeTruthy();
  await pressSave(user);
  expect(await screen.findByText("Test Tea 100 g was saved.")).toBeTruthy();
  const creates = calls.filter((call) => call.path === "createFood");
  expect(creates).toHaveLength(2);
  expect(creates[0]?.input["id"]).toBe(creates[1]?.input["id"]);
  expect(names()).toEqual(["createFood", "setBarcode", "createFood", "setBarcode"]);
});

test("an edit opens with the food and its categories filled in, keeps its measure fixed, and sends only what changed", async () => {
  const user = userEvent.setup();
  const { api, calls, names } = fakeHost();
  show(api, "en", MILK);
  const boxes = await screen.findAllByLabelText(/^Name/);
  const parentName = present(boxes[0]);
  const name = present(boxes[1]);
  expect(parentName).toHaveProperty("value", "Test Dairy");
  expect(name).toHaveProperty("value", "Test Milk 1 L");
  expect(screen.getByLabelText(/^Brand/)).toHaveProperty("value", "Test Dairy Co");
  expect(screen.getByLabelText(/^Package size/)).toHaveProperty("value", "1000");
  expect(screen.getByText(/Measured in millilitres/)).toBeTruthy();
  expect(screen.queryByRole("radio", { name: /^Category/ })).toBeNull();
  expect(screen.getByLabelText("Barcode")).toHaveProperty("value", "40000001");
  expect(screen.queryByDisplayValue("40000002")).toBeNull();
  expect(screen.getByRole("radio", { name: "Ask for a date each time" })).toHaveProperty("checked", true);

  await user.clear(name);
  await user.type(name, "Test Milk 1 L Whole");
  await user.clear(screen.getByLabelText("Barcode"));
  await user.click(screen.getByRole("button", { name: "Remove the card of Test Dairy" }));
  await user.click(screen.getByRole("button", { name: "Add a category above Test Milk 1 L Whole" }));
  await user.type(screen.getByLabelText("Add to a category"), "Milk drinks");
  await user.click(await screen.findByRole("button", { name: "Test Milk drinks" }));
  await pressSave(user, "Save changes");

  expect(await screen.findByText("Changes to Test Milk 1 L Whole were saved.")).toBeTruthy();
  // The form stays open, and the Save button says so for a moment.
  expect(screen.getByRole("button", { name: "Saved" })).toBeTruthy();
  expect(screen.getByRole("heading", { name: "Edit food" })).toBeTruthy();
  expect(await screen.findByRole("button", { name: "Save changes" }, { timeout: 4000 })).toBeTruthy();
  expect(names()).toEqual(["updateFood", "removeMembership", "addMembership", "removeBarcode"]);
  expect(calls.find((call) => call.path === "updateFood")?.input).toMatchObject({ id: MILK, expected_updated_at: VERSION, name: "Test Milk 1 L Whole", loose: false, package_size: 1000, brand: "Test Dairy Co" });
  expect(calls.find((call) => call.path === "addMembership")?.input).toEqual({ category_id: OTHER_MILK, member_id: MILK });
  expect(calls.find((call) => call.path === "removeMembership")?.input).toEqual({ category_id: DAIRY, member_id: MILK });
  expect(calls.find((call) => call.path === "removeBarcode")?.input).toEqual({ barcode: "40000001" });
});

test("changing the barcode replaces the one shown, in its place, and leaves the product's others (B3)", async () => {
  const user = userEvent.setup();
  const { api, calls, names } = fakeHost();
  show(api, "en", MILK);
  const box = await screen.findByLabelText("Barcode");
  await user.clear(box);
  await user.type(box, "40000003");
  await pressSave(user, "Save changes");
  expect(await screen.findByText("Changes to Test Milk 1 L were saved.")).toBeTruthy();
  expect(names()).toEqual(["replaceBarcode"]);
  expect(calls.find((call) => call.path === "replaceBarcode")?.input).toEqual({ product_id: MILK, barcode: "40000001", replacement: "40000003" });
});

test("a save that leaves the barcode box alone writes no barcode", async () => {
  const user = userEvent.setup();
  const { api, names } = fakeHost();
  show(api, "en", MILK);
  const size = await screen.findByLabelText(/^Package size/);
  await user.clear(size);
  await user.type(size, "900");
  await pressSave(user, "Save changes");
  expect(await screen.findByText("Changes to Test Milk 1 L were saved.")).toBeTruthy();
  expect(names()).toEqual(["updateFood"]);
});

test("the line beside Save says what is missing, and a barcode that is taken is named (B3)", async () => {
  const user = userEvent.setup();
  const { api, names } = fakeHost();
  show(api, "en");
  await screen.findByLabelText(/^Name/);
  expect(screen.getByText("Can’t save yet: fill in the name.")).toBeTruthy();
  await user.type(screen.getByLabelText(/^Name/), "Test Juice");
  expect(screen.getByText("Can’t save yet: fill in the package size.")).toBeTruthy();
  await user.type(screen.getByLabelText("Barcode"), "1234");
  expect(screen.getByText("A barcode has 8 to 14 digits.")).toBeTruthy();
  await user.type(screen.getByLabelText(/^Package size/), "250");
  expect(screen.getByText("Can’t save yet: put the barcode right.")).toBeTruthy();
  await user.clear(screen.getByLabelText("Barcode"));
  await user.type(screen.getByLabelText("Barcode"), "40000009");
  expect(await screen.findByText(/^This barcode already belongs to Test Milk/)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Save food" })).toHaveProperty("disabled", true);
  expect(names()).toEqual([]);
  await user.clear(screen.getByLabelText("Barcode"));
  expect(screen.getByText("Not saved yet.")).toBeTruthy();
});

test("deleting a food asks once, then archives it and says what happened (B18)", async () => {
  const user = userEvent.setup();
  const { api, calls, names } = fakeHost();
  show(api, "en", MILK);
  await user.click(await screen.findByRole("button", { name: "Delete food" }));
  expect(names()).toEqual([]);
  expect(screen.getByText("Delete Test Milk 1 L - 1 L - (Test Dairy Co)?")).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Keep it" }));
  expect(screen.queryByText("Delete Test Milk 1 L - 1 L - (Test Dairy Co)?")).toBeNull();
  await user.click(screen.getByRole("button", { name: "Delete food" }));
  await user.click(screen.getByRole("button", { name: "Yes, delete Test Milk 1 L - 1 L - (Test Dairy Co)" }));
  expect(await screen.findByText("Test Milk 1 L - 1 L - (Test Dairy Co) was deleted.")).toBeTruthy();
  expect(names()).toEqual(["archiveFood"]);
  expect(calls.find((call) => call.path === "archiveFood")?.input).toEqual({ id: MILK });
});

test("a new food has no delete button", async () => {
  const { api } = fakeHost();
  show(api, "en");
  await screen.findByLabelText(/^Name/);
  expect(screen.queryByRole("button", { name: "Delete food" })).toBeNull();
});

test("an edit that someone else changed while it was open says so, keeps what was typed, and still saves against the version it opened", async () => {
  const user = userEvent.setup();
  const { api, calls, changeElsewhere } = fakeHost({ refuseOnce: { path: "updateFood", code: "changed_since_read" } });
  const queryClient = show(api, "en", MILK);
  const name = present((await screen.findAllByLabelText(/^Name/))[1]);
  await user.clear(name);
  await user.type(name, "Test Milk 1 L Whole");
  expect(screen.queryByText(/Someone changed this food since you opened it\. Reload to see/)).toBeNull();

  // A live update (J8) makes the screen fetch again, and the fetch shows a newer version.
  changeElsewhere();
  await queryClient.invalidateQueries();
  expect(await screen.findByText(/Someone changed this food since you opened it\. Reload to see/)).toBeTruthy();
  expect(name).toHaveProperty("value", "Test Milk 1 L Whole");

  // Saving still sends the version the form opened with, so the host refuses it (rule 6.12) instead of overwriting.
  await pressSave(user, "Save changes");
  expect(calls.find((call) => call.path === "updateFood")?.input).toMatchObject({ id: MILK, expected_updated_at: VERSION });
  expect(await screen.findByText(/Reload the page and make your changes again/)).toBeTruthy();

  // Reload starts again from what is there now.
  await user.click(screen.getByRole("button", { name: "Reload" }));
  expect(present((await screen.findAllByLabelText(/^Name/))[1])).toHaveProperty("value", "Test Milk 1 L Organic");
  expect(screen.queryByText(/Someone changed this food since you opened it\. Reload to see/)).toBeNull();
});

test("a category above can be renamed from the food's form, and keeps growing upward", async () => {
  const user = userEvent.setup();
  const { api, calls, names } = fakeHost();
  show(api, "en", MILK);
  const parentName = present((await screen.findAllByLabelText(/^Name/))[0]);
  expect(screen.getByRole("button", { name: "Add a category above Test Dairy" })).toBeTruthy();
  await user.clear(parentName);
  await user.type(parentName, "Test Dairy Foods");
  await pressSave(user, "Save changes");
  expect(await screen.findByText("Changes to Test Milk 1 L were saved.")).toBeTruthy();
  expect(names()).toEqual(["updateFood"]);
  expect(calls.find((call) => call.path === "updateFood")?.input).toMatchObject({ id: DAIRY, name: "Test Dairy Foods", expected_updated_at: VERSION });
});

test("a category above can be changed for another, with the old one put above it, renaming neither", async () => {
  const user = userEvent.setup();
  const { api, calls, names } = fakeHost();
  show(api, "en", MILK);
  await user.click(await screen.findByRole("button", { name: "Choose another food in place of Test Dairy" }));
  await user.type(screen.getByRole("searchbox", { name: "Add to a category" }), "drinks");
  await user.click(screen.getByRole("button", { name: "Test Milk drinks" }));
  await user.click(screen.getByRole("button", { name: "Add a category above Test Milk drinks" }));
  await user.type(screen.getByRole("searchbox", { name: "Add to a category" }), "dairy");
  await user.click(screen.getByRole("button", { name: "Test Dairy" }));
  await pressSave(user, "Save changes");
  expect(await screen.findByText("Changes to Test Milk 1 L were saved.")).toBeTruthy();
  expect(names()).toEqual(["removeMembership", "addMembership", "addMembership"]);
  expect(calls.filter((call) => call.path.endsWith("Membership")).map((call) => call.input)).toEqual([
    { category_id: DAIRY, member_id: MILK },
    { category_id: OTHER_MILK, member_id: MILK },
    { category_id: DAIRY, member_id: OTHER_MILK },
  ]);
});

// What an earlier visit read stays cached after a save or a live update marks it out of date.
test("a category added above a category since it was last read is shown, not the cached answer from before", async () => {
  const { api } = fakeHost({ aboveDairy: "Test Fridge food" });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClient.setQueryData(api.catalog.parents.queryKey({ input: { id: DAIRY } }), []);
  await queryClient.invalidateQueries();
  show(api, "en", MILK, queryClient);
  expect(await screen.findByDisplayValue("Test Fridge food")).toBeTruthy();
});

test("an edit opens with the food as it is now, not as it was cached from an earlier visit", async () => {
  const { api, changeElsewhere } = fakeHost({ stock: false });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  // Everything the form waits for is cached, so nothing else holds it back while the food is read again.
  await queryClient.query(api.catalog.getFood.queryOptions({ input: { id: MILK } }));
  await queryClient.query(api.catalog.parents.queryOptions({ input: { id: MILK } }));
  await queryClient.query(api.catalog.listBarcodes.queryOptions({ input: { id: MILK } }));
  changeElsewhere();
  await queryClient.invalidateQueries();
  show(api, "en", MILK, queryClient);
  expect(await screen.findByDisplayValue("Test Milk 1 L Organic")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Reload" })).toBeNull();
});

test("a food whose address is not an ID is not found", async () => {
  const { api } = fakeHost();
  show(api, "en", "not-an-id");
  expect(await screen.findByText("The food could not be loaded.")).toBeTruthy();
});

test("a recipe's dish shows its name as text and offers no delete", async () => {
  const { api } = fakeHost({ dish: true });
  show(api, "en", MILK);
  expect(await screen.findByText("A recipe's dish. It is renamed and deleted from its recipe.")).toBeTruthy();
  expect(screen.getByText("Test Milk 1 L")).toBeTruthy();
  expect(screen.queryByDisplayValue("Test Milk 1 L")).toBeNull();
  expect(screen.queryByRole("button", { name: "Delete food" })).toBeNull();
});

test("a special category says it can be renamed but not deleted, and offers no delete (B20)", async () => {
  const { api } = fakeHost({ category: true, special: "vegetable" });
  show(api, "en", MILK);
  expect(await screen.findByText(/You can rename it, but not delete it/)).toBeTruthy();
  expect(screen.getByDisplayValue("Test Milk 1 L")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Delete food" })).toBeNull();
});

test("in a panel the form has no heading or links away of its own, and saves as on its own page", async () => {
  const user = userEvent.setup();
  const host = fakeHost();
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <CatalogApiProvider api={host.api}>
        <FoodForm locale="en" foodId={MILK} embedded />
      </CatalogApiProvider>
    </QueryClientProvider>,
  );
  const name = await screen.findByDisplayValue("Test Milk 1 L");
  expect(screen.queryByRole("heading", { name: "Edit food" })).toBeNull();
  expect(screen.queryByRole("link", { name: "Back to stock" })).toBeNull();
  await user.clear(name);
  await user.type(name, "Test Milk Whole");
  await pressSave(user, "Save changes");
  await waitFor(() => { expect(host.names()).toContain("updateFood"); });
});

test("speaks Dutch", async () => {
  const { api } = fakeHost();
  show(api, "nl");
  expect(await screen.findByRole("heading", { name: "Nieuw voedsel" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Voedsel opslaan" })).toBeTruthy();
});

// D3: an unknown barcode opens the form with what Open Food Facts suggested, and the form opens whatever the answer was.
function showFromBarcode(api: CatalogApi, locale: Locale, find: (barcode: string) => Promise<BarcodeLookup>) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <CatalogApiProvider api={api}>
        <FoodFromBarcode locale={locale} barcode="5449000000996" find={find} />
      </CatalogApiProvider>
    </QueryClientProvider>,
  );
}

const SUGGESTION: BarcodeLookup = {
  status: "found",
  product: { barcode: "5449000000996", name: "Test Cola", name_language: "en", brand: "Testco", measure: "ml", package_size: 330, category_tags: ["en:colas"], nutrition: null },
};

test("a found barcode fills in the name, brand, size and measure, and says to check them", async () => {
  const host = fakeHost();
  showFromBarcode(host.api, "en", () => Promise.resolve(SUGGESTION));
  expect(screen.getByText("Looking this barcode up on Open Food Facts…")).toBeTruthy();
  expect(await screen.findByText("Filled in from the barcode")).toBeTruthy();
  expect(screen.getByDisplayValue("Test Cola")).toBeTruthy();
  expect(screen.getByDisplayValue("Testco")).toBeTruthy();
  expect(screen.getByDisplayValue("330")).toBeTruthy();
  expect(screen.getByDisplayValue("5449000000996")).toBeTruthy();
  expect(screen.getByRole("radio", { name: /millilit/iu })).toHaveProperty("checked", true);
});

test("a name in another language than the household's is marked as such", async () => {
  const host = fakeHost();
  showFromBarcode(host.api, "nl", () => Promise.resolve(SUGGESTION));
  expect(await screen.findByText(/geen naam in jouw taal/u)).toBeTruthy();
  expect(screen.getByText(/in het Engels/u)).toBeTruthy();
});

test("an unknown barcode and an unreachable source each open an empty form with the barcode, and say why", async () => {
  const unknown = fakeHost();
  showFromBarcode(unknown.api, "en", () => Promise.resolve({ status: "not_found" }));
  expect(await screen.findByText(/does not know this barcode/u)).toBeTruthy();
  expect(screen.getByDisplayValue("5449000000996")).toBeTruthy();
  cleanup();
  const down = fakeHost();
  showFromBarcode(down.api, "en", () => Promise.resolve({ status: "unavailable", reason: "busy" }));
  expect(await screen.findByText(/could not be reached/u)).toBeTruthy();
  expect(screen.getByDisplayValue("5449000000996")).toBeTruthy();
});

test("B6, B8: the form shows the density a category gives, and saves one typed on the food", async () => {
  const user = userEvent.setup();
  const host = fakeHost({ inherited: 1.03 });
  show(host.api, "en", MILK);
  expect(await screen.findByText("From Test Dairy: 1.03. Type a number to use another.")).toBeTruthy();
  expect(screen.getByRole("textbox", { name: /^Density/u })).toHaveProperty("placeholder", "1.03");
  await user.type(screen.getByRole("textbox", { name: /^Density/u }), "1,02");
  await user.click(screen.getByRole("button", { name: /^Save/u }));
  await waitFor(() => { expect(host.calls.find((call) => call.path === "updateFood")?.input["density"]).toBe(1.02); });
});

test("B8a: the density box shows 1 where nothing sets one", async () => {
  show(fakeHost().api, "en", MILK);
  expect(await screen.findByRole("textbox", { name: /^Density/u })).toHaveProperty("placeholder", "1");
});

test("a person with nutrition off sees no nutrition boxes, and none are sent", async () => {
  const user = userEvent.setup();
  const { api, names } = fakeHost({ nutrition: { tracking: false, values: [{ code: "protein", per_100: 3, source: "label" }] } });
  show(api, "en", MILK);
  await screen.findByDisplayValue("Test Milk 1 L");
  expect(screen.queryByText(/Nutrition per 100/)).toBeNull();
  await pressSave(user, "Save changes");
  expect(names()).not.toContain("setFoodValues");
});

test("an empty box is unknown, a 0 is 0, and a comma is a decimal mark in Dutch", async () => {
  const user = userEvent.setup();
  const { api, calls } = fakeHost({ nutrition: { tracking: true, values: [{ code: "protein", per_100: 3.5, source: "open_food_facts" }, { code: "fat", per_100: 1, source: "label" }] } });
  show(api, "nl", MILK);
  await user.click(await screen.findByText("Voedingswaarde per 100 ml"));
  expect(screen.getByLabelText(/^Eiwitten/)).toHaveProperty("value", "3,5");
  await user.clear(screen.getByLabelText(/^Vet/));
  await user.type(screen.getByLabelText(/^Zout/), "0");
  await user.type(screen.getByLabelText(/^Suikers/), "4,75");
  await pressSave(user, "Wijzigingen opslaan");
  await waitFor(() => { expect(calls.map((call) => call.path)).toContain("setFoodValues"); });
  expect(calls.find((call) => call.path === "setFoodValues")?.input).toEqual({
    food_id: MILK,
    expected_updated_at: VERSION,
    values: [
      { code: "sugars", per_100: 4.75, source: "label" },
      { code: "protein", per_100: 3.5, source: "open_food_facts" },
      { code: "salt", per_100: 0, source: "label" },
    ],
  });
});

/** The suggestion with a label's values, as the lookup passes them on. */
const WITH_VALUES: BarcodeLookup = {
  status: "found",
  product: {
    ...SUGGESTION.product,
    name_language: "nl",
    nutrition: { per: "ml", values: [{ code: "energy_kcal", per_100: 42 }, { code: "sugars", per_100: 10.6 }], carbohydrate_unclear: 45 },
  },
};

test("B3, L11: a label's values fill the boxes, with the carbohydrate to check, and save with where they came from", async () => {
  const user = userEvent.setup();
  const host = fakeHost({ nutrition: { tracking: true } });
  showFromBarcode(host.api, "en", () => Promise.resolve(WITH_VALUES));
  expect(await screen.findByRole("textbox", { name: /^Energy/u })).toHaveProperty("value", "42");
  expect(screen.getByRole("textbox", { name: /^Sugars/u })).toHaveProperty("value", "10.6");
  const carbohydrate = screen.getByRole("textbox", { name: /^Carbohydrate/u });
  expect(carbohydrate).toHaveProperty("value", "");
  expect(screen.getByText("The barcode lookup gives 45 g, but not whether that includes fibre. Check the package.")).toBeTruthy();
  await user.type(carbohydrate, "11");
  expect(screen.queryByText(/whether that includes fibre/u)).toBeNull();
  await user.clear(screen.getByRole("textbox", { name: /^Sugars/u }));
  await user.type(screen.getByRole("textbox", { name: /^Sugars/u }), "11");
  await pressSave(user, "Save food");
  await waitFor(() => { expect(host.names()).toContain("setFoodValues"); });
  expect(host.calls.find((call) => call.path === "setFoodValues")?.input["values"]).toEqual([
    { code: "energy_kcal", per_100: 42, per_measure: null, source: "open_food_facts" },
    { code: "sugars", per_100: 11, source: "manual" },
    { code: "carbohydrate", per_100: 11, source: "label" },
  ]);
  expect(host.calls.find((call) => call.path === "setExternalRef")?.input).toMatchObject({ source: "open_food_facts", external_id: "5449000000996", name_language: "nl", source_categories: ["en:colas"] });
});

test("B8a: a label per 100 ml is converted when the food is changed to grams", async () => {
  const user = userEvent.setup();
  showFromBarcode(fakeHost({ nutrition: { tracking: true } }).api, "en", () => Promise.resolve(WITH_VALUES));
  expect(await screen.findByRole("textbox", { name: /^Energy/u })).toHaveProperty("value", "42");
  await user.click(screen.getByRole("radio", { name: /gram/iu }));
  expect(screen.getByRole("textbox", { name: /^Energy/u })).toHaveProperty("value", "42");
  await user.type(screen.getByRole("textbox", { name: /^Density/u }), "1.05");
  // 100 g is 95.238 ml.
  expect(screen.getByRole("textbox", { name: /^Energy/u })).toHaveProperty("value", "40");
  expect(screen.getByText(/^The label is per 100 ml/u)).toBeTruthy();
});

test("B8a: a converted label is saved as the label has it", async () => {
  const user = userEvent.setup();
  const host = fakeHost({ nutrition: { tracking: true } });
  showFromBarcode(host.api, "en", () => Promise.resolve(WITH_VALUES));
  await screen.findByRole("textbox", { name: /^Energy/u });
  await user.click(screen.getByRole("radio", { name: /gram/iu }));
  await user.type(screen.getByRole("textbox", { name: /^Density/u }), "1.05");
  await pressSave(user, "Save food");
  await waitFor(() => { expect(host.names()).toContain("setFoodValues"); });
  expect(host.calls.find((call) => call.path === "setFoodValues")?.input["values"]).toContainEqual({ code: "energy_kcal", per_100: 42, per_measure: "ml", source: "open_food_facts" });
});

test("a person with nutrition off saves a scanned product without its values", async () => {
  const user = userEvent.setup();
  const host = fakeHost({ nutrition: { tracking: false } });
  showFromBarcode(host.api, "en", () => Promise.resolve(WITH_VALUES));
  await screen.findByDisplayValue("Test Cola");
  expect(screen.queryByText(/Nutrition per 100/u)).toBeNull();
  await pressSave(user, "Save food");
  await waitFor(() => { expect(host.names()).toContain("setExternalRef"); });
  expect(host.names()).not.toContain("setFoodValues");
});

// A category's form has boxes and a range: both ask for the settings, under one cache key.
test("saving a category refetches what it shows without asking a query that can't be asked", async () => {
  const user = userEvent.setup();
  const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const { api, calls } = fakeHost({ category: true, nutrition: { tracking: true } });
  show(api, "en", MILK);
  const [name] = await screen.findAllByRole("textbox", { name: /^Name/ });
  await waitFor(() => { expect(calls.some((call) => call.path === "getFoodNutrition")).toBe(true); });
  await user.type(present(name), " renamed");
  await pressSave(user, "Save changes");
  await waitFor(() => { expect(calls.some((call) => call.path === "updateFood")).toBe(true); });
  await waitFor(() => { expect(screen.getByRole("button", { name: /Saved/ })).toBeDefined(); });
  expect(logged.mock.calls.filter((call) => String(call[0]).includes("skipToken"))).toEqual([]);
  logged.mockRestore();
});


test("a category has no shelf life, and a new product asks for a best-before date", async () => {
  const user = userEvent.setup();
  const { api } = fakeHost();
  show(api, "en");
  await user.click(await screen.findByRole("radio", { name: /^Category/ }));
  expect(screen.queryByRole("radio", { name: "Ask for a date each time" })).toBeNull();
  await user.click(screen.getByRole("radio", { name: /^Product/ }));
  expect(screen.getByRole("radio", { name: "Ask for a date each time" })).toHaveProperty("checked", true);
  expect(screen.getByRole("button", { name: "Best before" }).getAttribute("aria-pressed")).toBe("true");
});

const CANNED = "01900000-0000-7000-8000-000000000021";
const CANNED_ROW = { id: CANNED, name: "Test Canned goods", only_for: null, date_type: "best_before", sealed_days: 730, opened_days: null, frozen_days: null, thawed_days: null, sealed_unit: "year", opened_unit: null, frozen_unit: null, thawed_unit: null, usually_frozen: false, created_at: VERSION, updated_at: VERSION, products: [] };

test("C2a: a new product starts with what products with like Open Food Facts categories picked, and saves it", async () => {
  const user = userEvent.setup();
  const host = fakeHost({ shelfLives: [CANNED_ROW], like: { alike: [MILK], picked: CANNED } });
  showFromBarcode(host.api, "en", () => Promise.resolve(SUGGESTION));
  expect(await screen.findByText("Like Test Milk 1 L.")).toBeTruthy();
  expect(screen.getByRole("radio", { name: "Use a shelf life" })).toHaveProperty("checked", true);
  expect(screen.getByRole("combobox", { name: "Shelf life" })).toHaveProperty("value", "Test Canned goods");
  await pressSave(user);
  await waitFor(() => { expect(host.calls.find((call) => call.path === "setFoodShelfLife")?.input["pick"]).toEqual({ kind: "shelf_life", shelf_life_id: CANNED }); });
});

test("C2a: a category put on the form suggests what most of it uses, until the person picks", async () => {
  const user = userEvent.setup();
  const host = fakeHost({ shelfLives: [CANNED_ROW], like: { members: [MILK], picked: CANNED } });
  show(host.api, "en");
  await user.type(await screen.findByLabelText(/^Name/), "Test Yoghurt");
  expect(screen.getByRole("radio", { name: "Ask for a date each time" })).toHaveProperty("checked", true);
  await user.click(screen.getByRole("button", { name: "Add a category above Test Yoghurt" }));
  await user.type(screen.getByLabelText("Add to a category"), "Test Dairy");
  await user.click(await screen.findByRole("button", { name: /^Test Dairy/u }));
  expect(await screen.findByText("Most of Test Dairy uses this.")).toBeTruthy();
  await user.click(screen.getByRole("radio", { name: "Ask for a date each time" }));
  expect(screen.queryByText("Most of Test Dairy uses this.")).toBeNull();
  expect(screen.getByRole("radio", { name: "Ask for a date each time" })).toHaveProperty("checked", true);
});

test("C2: a shelf life is found by typing part of its name", async () => {
  const user = userEvent.setup();
  const fresh = { ...CANNED_ROW, id: "01900000-0000-7000-8000-000000000022", name: "Test Fresh" };
  const host = fakeHost({ shelfLives: [CANNED_ROW, fresh] });
  show(host.api, "en");
  await user.click(await screen.findByRole("radio", { name: "Use a shelf life" }));
  const box = screen.getByRole("combobox", { name: "Shelf life" });
  await user.type(box, "fre");
  expect(screen.getAllByRole("option")).toHaveLength(1);
  await user.keyboard("{Enter}");
  expect(box).toHaveProperty("value", "Test Fresh");
  await user.clear(box);
  await user.type(box, "zzz");
  expect(screen.getByText("No shelf life has that name.")).toBeTruthy();
});

const USDA: FoodSearch = {
  status: "found",
  foods: [{ fdc_id: 9000001, name: "Testfruit, raw", category: "Test Fruits", values: [{ code: "energy_kcal", per_100: 97 }, { code: "carbohydrate", per_100: 21.3 }] }],
};

test("fills a loose product's boxes from a picked USDA food, and remembers which it was (B4, B13)", async () => {
  const user = userEvent.setup();
  const host = fakeHost({ nutrition: { tracking: true }, foodSearch: USDA });
  show(host.api, "en");
  await user.type(await screen.findByLabelText(/^Name/), "Testfruit");
  await user.click(screen.getByRole("radio", { name: /Grams/ }));
  await user.click(await screen.findByText("Nutrition per 100 g"));
  // A packaged product has its label, not this search.
  expect(screen.queryByRole("button", { name: "Search USDA" })).toBeNull();
  await user.click(screen.getByRole("checkbox", { name: /Loose/ }));
  // The food's name is searched until something else is typed; Enter searches and saves nothing.
  await user.click(screen.getByRole("button", { name: "Search USDA" }));
  await user.type(screen.getByLabelText("Search USDA by name"), "{Enter}");
  expect(await screen.findByText("97 kcal, protein unknown, fat unknown, carbohydrate 21.3 g")).toBeTruthy();
  expect(screen.getByText("1 food found.")).toBeTruthy();
  expect(host.searched).toEqual(["Testfruit"]);
  await user.type(screen.getByRole("textbox", { name: /^Protein/ }), "9");
  await user.click(screen.getByRole("button", { name: /^Testfruit, raw/ }));
  expect(screen.getByRole("textbox", { name: /Energy/ })).toHaveProperty("value", "97");
  expect(screen.getByRole("textbox", { name: /^Protein/ })).toHaveProperty("value", "");
  await user.type(screen.getByRole("textbox", { name: /^Fat/ }), "1");
  await pressSave(user);
  await waitFor(() => { expect(host.calls.some((call) => call.path === "setFoodValues")).toBe(true); });
  expect(host.calls.find((call) => call.path === "setExternalRef")?.input).toMatchObject({ source: "usda_fdc", external_id: "9000001", name_language: null, source_categories: ["Test Fruits"] });
  expect(host.calls.find((call) => call.path === "setFoodValues")?.input["values"]).toEqual([
    { code: "energy_kcal", per_100: 97, per_measure: null, source: "usda_fdc" },
    { code: "fat", per_100: 1, source: "label" },
    { code: "carbohydrate", per_100: 21.3, per_measure: null, source: "usda_fdc" },
  ]);
});

test("a picked USDA food takes the place of every saved value, so that two sources are never mixed", async () => {
  const user = userEvent.setup();
  const host = fakeHost({ nutrition: { tracking: true, values: [{ code: "protein", per_100: 3.5, source: "label" }] }, foodSearch: USDA });
  show(host.api, "en", MILK);
  await user.click(await screen.findByText("Nutrition per 100 ml"));
  await user.click(screen.getByRole("checkbox", { name: /Loose/ }));
  const pick = async () => {
    await user.click(screen.getByRole("button", { name: "Search USDA" }));
    await user.click(await screen.findByRole("button", { name: /^Testfruit, raw/ }));
  };
  await pick();
  expect(screen.getByRole("textbox", { name: /^Protein/ })).toHaveProperty("value", "");
  // Undo puts back what was there.
  await user.click(screen.getByRole("button", { name: "Undo" }));
  expect(screen.getByRole("textbox", { name: /^Protein/ })).toHaveProperty("value", "3.5");
  await pick();
  await pressSave(user, "Save changes");
  await waitFor(() => { expect(host.calls.some((call) => call.path === "setFoodValues")).toBe(true); });
  // USDA's are per 100 g, and the milk is measured in ml: they are kept as they are and converted when shown (B8a).
  expect(host.calls.find((call) => call.path === "setFoodValues")?.input["values"]).toEqual([
    { code: "energy_kcal", per_100: 97, per_measure: "g", source: "usda_fdc" },
    { code: "carbohydrate", per_100: 21.3, per_measure: "g", source: "usda_fdc" },
  ]);
});

test("says how to get the USDA list when it isn't downloaded", async () => {
  const user = userEvent.setup();
  const host = fakeHost({ nutrition: { tracking: true }, foodSearch: { status: "unavailable", reason: "not_downloaded" } });
  show(host.api, "en");
  await user.type(await screen.findByLabelText(/^Name/), "Testfruit");
  await user.click(await screen.findByText(/^Nutrition per 100/));
  await user.click(screen.getByRole("checkbox", { name: /Loose/ }));
  await user.click(screen.getByRole("button", { name: "Search USDA" }));
  expect(await screen.findByText(/bun run usda:download/)).toBeTruthy();
});

const box = (name: RegExp) => screen.getByRole("textbox", { name });

test("B5b: an empty box shows the category's default in grey, and only what is typed is saved", async () => {
  const user = userEvent.setup();
  const host = fakeHost({ nutrition: { tracking: true }, defaults: { values: [{ code: "energy_kcal", per_100: 43, per_measure: null, source: "manual" }], from: [DAIRY] } });
  show(host.api, "en", MILK);
  await user.click(await screen.findByText("Nutrition per 100 ml"));
  expect(await screen.findByText("The grey values come from Test Dairy. Type in a box to give this product its own value.")).toBeTruthy();
  expect(host.calls.find((call) => call.path === "getFoodDefaults")?.input).toEqual({ food_id: MILK, measure: "ml", above: [{ category_id: DAIRY, distance: 1 }] });
  expect(box(/^Energy/)).toMatchObject({ value: "", placeholder: "43" });
  expect(box(/^Fat/)).toMatchObject({ value: "", placeholder: "Unknown" });
  await user.type(box(/^Fat/), "2");
  await pressSave(user, "Save changes");
  await waitFor(() => { expect(host.names()).toContain("setFoodValues"); });
  expect(host.calls.find((call) => call.path === "setFoodValues")?.input["values"]).toEqual([{ code: "fat", per_100: 2, source: "label" }]);
});

test("B5b: categories that conflict are named in sight until the boxes they differ on are filled", async () => {
  const user = userEvent.setup();
  const host = fakeHost({ nutrition: { tracking: true }, defaults: { conflicts: [{ code: "energy_kcal", category_ids: [DAIRY, OTHER_MILK] }] } });
  show(host.api, "en", MILK);
  expect(await screen.findByText("The categories’ nutrition values conflict")).toBeTruthy();
  expect(screen.getByText(/^Test Dairy and Test Milk drinks have different values, so none of them are used/)).toBeTruthy();
  expect(box(/^Energy/).closest("details")).toHaveProperty("open", true);
  await user.type(box(/^Energy/), "43");
  expect(screen.queryByText("The categories’ nutrition values conflict")).toBeNull();
  expect(screen.getByText("Copy these from the package. Test Dairy and Test Milk drinks have different values, so an empty box means unknown, not 0.")).toBeTruthy();
});

test("B5b: values per 100 of the other measure are said not to be used", async () => {
  const host = fakeHost({ nutrition: { tracking: true }, defaults: { other_measure: [DAIRY] } });
  show(host.api, "en", MILK);
  expect(await screen.findByText(/Test Dairy has values per 100 g, so they aren’t used here/)).toBeTruthy();
  expect(box(/^Energy/)).toMatchObject({ placeholder: "" });
});

test("B5b: a category's defaults are typed or picked from USDA, in a box that is open", async () => {
  const user = userEvent.setup();
  const host = fakeHost({ category: true, nutrition: { tracking: true }, foodSearch: USDA });
  show(host.api, "en", MILK);
  expect((await screen.findByText("Default nutrition per 100 ml")).closest("details")).toHaveProperty("open", true);
  expect(screen.getByRole("button", { name: "Search USDA" })).toBeTruthy();
  await user.type(box(/^Protein/), "3.4");
  await pressSave(user, "Save changes");
  await waitFor(() => { expect(host.names()).toContain("setFoodValues"); });
  // A category has no label to copy from.
  expect(host.calls.find((call) => call.path === "setFoodValues")?.input).toMatchObject({ food_id: MILK, values: [{ code: "protein", per_100: 3.4, source: "manual" }] });
});

/** A category's basis over two products, none in stock. */
function basisOf(more: Record<string, unknown>) {
  const energy = { status: "known", range: { min: 43, avg: 43, max: 43 } };
  return { kind: "category", sources: Object.fromEntries(CODES.map((code) => [code, "all"])), listed: 2, in_stock: 0, used: [MILK, OTHER_MILK].map((food_id) => ({ food_id, in_stock: false, energy })), left_out: [], assumed_density: [], on_defaults: [], all_on_its_defaults: false, ...more };
}

test("B5b: a category says how many of the products behind its range are on default values", async () => {
  show(fakeHost({ category: true, nutrition: { tracking: true }, basis: basisOf({ on_defaults: [MILK] }) }).api, "en", MILK);
  expect(await screen.findByText("None in stock: the range covers all 2 products you have listed, 1 of them on default values.")).toBeTruthy();
  cleanup();
  show(fakeHost({ category: true, nutrition: { tracking: true }, basis: basisOf({ on_defaults: [MILK, OTHER_MILK], all_on_its_defaults: true }) }).api, "en", MILK);
  expect(await screen.findByText("Both products inside use the default values.")).toBeTruthy();
  // The rows would only repeat the boxes.
  expect(screen.queryByRole("definition")).toBeNull();
  cleanup();
  show(fakeHost({ category: true, nutrition: { tracking: true }, basis: basisOf({ listed: 0, used: [], sources: Object.fromEntries(CODES.map((code) => [code, "default"])) }) }).api, "en", MILK);
  expect(await screen.findByText("No food inside yet.")).toBeTruthy();
});

test("B9: a category's minimum in stock is shown, changed against what was read and taken away", async () => {
  const user = userEvent.setup();
  const { api, calls } = fakeHost({ category: true, minimum: 500 });
  show(api, "en", MILK);
  const box = await screen.findByRole<HTMLInputElement>("textbox", { name: /^Minimum in stock/ });
  expect(box.value).toBe("500");
  await user.clear(box);
  await user.type(box, "750");
  await pressSave(user, "Save changes");
  await waitFor(() => { expect(calls.find((call) => call.path === "setKeepStocked")?.input).toEqual({ food_id: MILK, min_amount: 750, expected_updated_at: VERSION }); });
});

test("B9a: a food that is never kept in stock is refused a minimum", async () => {
  const user = userEvent.setup();
  const { api, names } = fakeHost({ category: true });
  show(api, "en", MILK);
  await user.type(await screen.findByRole("textbox", { name: /^Minimum in stock/ }), "200");
  await user.click(screen.getByText("Rarely needed"));
  await user.click(screen.getByRole("checkbox", { name: /^Never kept in stock/ }));
  expect(await screen.findByText("A food that is never kept in stock can’t have a minimum in stock.")).toBeTruthy();
  expect(names()).not.toContain("setKeepStocked");
});
