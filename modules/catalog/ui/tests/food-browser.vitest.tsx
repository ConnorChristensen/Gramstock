// The food tree in a DOM, against a stand-in for the catalog API: levels open on demand, and each food names its categories.
import { createORPCClient, type ClientContext, type ClientLink } from "@orpc/client";
import type { ContractRouterClient } from "@orpc/contract";
import { createTanstackQueryUtils } from "@orpc/tanstack-query";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { catalogContract } from "@gramstock/catalog-contract/routes";
import { nutritionContract } from "@gramstock/nutrition-contract/routes";
import { CatalogApiProvider, type CatalogApi } from "../src/api.tsx";
import { FoodBrowser } from "../src/food-browser.tsx";
import type { Locale } from "../src/messages.ts";

afterEach(cleanup);

const DAIRY = "01900000-0000-7000-8000-000000000010";
const MILK = "01900000-0000-7000-8000-000000000011";
const SALT = "01900000-0000-7000-8000-000000000012";

const view = (id: string, name: string, kind: "product" | "category") => ({ kind, food: { id, name, measure: "g" }, ...(kind === "product" ? { product: { brand: null, package_size: null } } : {}) });

/** `nutrition` is the person's switch and the gaps, where nutrition is installed. */
function show(locale: Locale, top: unknown[], barcoded: unknown = null, nutrition: { tracking: boolean; gaps: unknown[] } | null = null) {
  const link: ClientLink<ClientContext> = {
    call: (path, input) => {
      const body = typeof input === "object" && input !== null ? input : {};
      switch (path.join(".")) {
        case "getSettings":
          return Promise.resolve({ tracking: nutrition?.tracking === true, energy_unit: "kcal", energy_unit_is_default: true, updated_at: null });
        case "listGaps":
          return Promise.resolve({ gaps: nutrition?.gaps ?? [], unconfirmed: [] });
        case "browse":
          return Promise.resolve("category_id" in body && body.category_id === DAIRY ? [view(MILK, "Test Milk 1 L", "product")] : top);
        case "parents":
          return Promise.resolve("id" in body && body.id === MILK ? [view(DAIRY, "Test Dairy", "category")] : []);
        case "listFoods":
          return Promise.resolve(top);
        case "findByBarcode":
          return Promise.resolve("barcode" in body && body.barcode === "4006381333931" && barcoded !== null ? { product: barcoded } : null);
        default:
          return Promise.reject(new Error(`unexpected call ${path.join(".")}`));
      }
    },
  };
  const api: CatalogApi = { catalog: createTanstackQueryUtils(createORPCClient<ContractRouterClient<typeof catalogContract>>(link)), stock: null, nutrition: nutrition === null ? null : createTanstackQueryUtils(createORPCClient<ContractRouterClient<typeof nutritionContract>>(link)) };
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <CatalogApiProvider api={api}>
        <FoodBrowser locale={locale} />
      </CatalogApiProvider>
    </QueryClientProvider>,
  );
}

test("shows the top level, opens a category to its members, and names a food's categories", async () => {
  show("en", [view(DAIRY, "Test Dairy", "category"), view(SALT, "Test Salt", "product")]);
  expect(await screen.findByText("Test Salt")).toBeTruthy();
  expect(screen.queryByText("Test Milk 1 L")).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: "Show what is inside Test Dairy" }));
  expect(await screen.findByText("Test Milk 1 L")).toBeTruthy();
  expect(await screen.findByText(/In Test Dairy/)).toBeTruthy();
  expect(screen.getByRole("link", { name: /Test Milk 1 L/ }).getAttribute("href")).toBe(`/foods/${MILK}`);
  await userEvent.click(screen.getByRole("button", { name: "Hide what is inside Test Dairy" }));
  expect(screen.queryByText("Test Milk 1 L")).toBeNull();
});

test("searches by name, brand and barcode, and clears back to the tree", async () => {
  const salt = { ...view(SALT, "Test Salt", "product"), product: { brand: "Test Brand", package_size: null } };
  show("en", [view(DAIRY, "Test Dairy", "category"), salt], salt);
  const box = screen.getByRole("searchbox", { name: "Search foods" });
  await userEvent.type(box, "DAIR");
  expect(await screen.findByRole("link", { name: /Test Dairy/ })).toBeTruthy();
  expect(screen.queryByRole("link", { name: /Test Salt/ })).toBeNull();
  await userEvent.clear(box);
  await userEvent.type(box, "brand");
  expect(await screen.findByRole("link", { name: /Test Salt/ })).toBeTruthy();
  await userEvent.clear(box);
  await userEvent.type(box, "4006381333931");
  expect(await screen.findByRole("link", { name: /Test Salt/ })).toBeTruthy();
  await userEvent.clear(box);
  await userEvent.type(box, "nothing like it");
  await userEvent.click(await screen.findByRole("button", { name: "Clear search" }));
  expect(await screen.findByRole("link", { name: /Test Dairy/ })).toBeTruthy();
});

test("says so when there are no foods, in Dutch too", async () => {
  show("nl", []);
  expect(await screen.findByText("Nog geen voedsel")).toBeTruthy();
});

test("B11: foods that lack a value are marked, and can be listed alone", async () => {
  const top = [view(DAIRY, "Test Dairy", "category"), view(SALT, "Test Salt", "product"), view(MILK, "Test Milk 1 L", "product")];
  show("en", top, null, { tracking: true, gaps: [{ food_id: SALT, missing: ["carbohydrate"] }, { food_id: MILK, missing: ["protein", "fat", "salt", "fibre"] }] });
  expect(await screen.findByText("Carbs unknown")).toBeTruthy();
  expect(screen.getByText("Protein and 3 more unknown")).toBeTruthy();
  expect((await screen.findByRole("button", { name: "All 3" })).getAttribute("aria-pressed")).toBe("true");
  await userEvent.click(screen.getByRole("button", { name: "Data gaps 2" }));
  expect(screen.queryByRole("link", { name: /^Test Dairy/ })).toBeNull();
  expect(screen.getByRole("link", { name: /Test Salt/ })).toBeTruthy();
  await userEvent.type(screen.getByRole("searchbox"), "milk");
  expect(screen.queryByRole("link", { name: /Test Salt/ })).toBeNull();
  expect(screen.getByRole("link", { name: /Test Milk/ })).toBeTruthy();
});

test("A4: a person with nutrition off sees no filters and no marks", async () => {
  show("en", [view(SALT, "Test Salt", "product")], null, { tracking: false, gaps: [{ food_id: SALT, missing: ["protein"] }] });
  expect(await screen.findByText("Test Salt")).toBeTruthy();
  expect(screen.queryByRole("button", { name: /Data gaps/ })).toBeNull();
  expect(screen.queryByText("Protein unknown")).toBeNull();
});
