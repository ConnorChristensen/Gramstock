// The shelf lives page in a DOM, against a small in-memory stand-in for the APIs: what it lists, what its editor refuses and
// sends, and what deleting asks.
import { createORPCClient, type ClientContext, type ClientLink } from "@orpc/client";
import type { ContractRouterClient } from "@orpc/contract";
import { createTanstackQueryUtils } from "@orpc/tanstack-query";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { catalogContract } from "@gramstock/catalog-contract/routes";
import { stockContract } from "@gramstock/stock-contract/routes";
import { CatalogApiProvider, type CatalogApi } from "../src/api.tsx";
import { ShelfLives } from "../src/shelf-lives.tsx";

afterEach(cleanup);

const TINS = "01900000-0000-7000-8000-000000000011";
const MILK_LIFE = "01900000-0000-7000-8000-000000000012";
const BEANS = "01900000-0000-7000-8000-000000000013";
const VERSION = "2026-12-21T09:00:00.000Z";

const values = { only_for: null, date_type: "best_before", sealed_days: null, opened_days: null, frozen_days: null, thawed_days: null, sealed_unit: null, opened_unit: null, frozen_unit: null, thawed_unit: null, usually_frozen: false, created_at: VERSION, updated_at: VERSION };
const tins = { ...values, id: TINS, name: "Test Tins", sealed_days: 730, sealed_unit: "year", products: [BEANS] };
const milk = { ...values, id: MILK_LIFE, name: "Test Milk", date_type: "use_by", sealed_days: 7, sealed_unit: "day", products: [] };

interface Call {
  readonly path: string;
  readonly input: unknown;
}

function show(rows: readonly Record<string, unknown>[] = [milk, tins]) {
  const calls: Call[] = [];
  const link: ClientLink<ClientContext> = {
    call: (path, input) => {
      const name = path.join(".");
      calls.push({ path: name, input });
      switch (name) {
        case "listShelfLives":
          return Promise.resolve(rows);
        case "getFoods":
          return Promise.resolve([{ kind: "product", food: { id: BEANS, name: "Test Beans", measure: "g" }, product: { brand: null, package_size: 400, loose: false } }]);
        default:
          return Promise.resolve(null);
      }
    },
  };
  const api: CatalogApi = {
    catalog: createTanstackQueryUtils(createORPCClient<ContractRouterClient<typeof catalogContract>>(link)),
    stock: createTanstackQueryUtils(createORPCClient<ContractRouterClient<typeof stockContract>>(link)),
    nutrition: null,
  };
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <CatalogApiProvider api={api}>
        <ShelfLives locale="en" />
      </CatalogApiProvider>
    </QueryClientProvider>,
  );
  return calls;
}

test("C2b: each shelf life shows its values and how many products use it", async () => {
  show();
  expect((await screen.findByRole("button", { name: /Test Tins/ })).textContent).toContain("Best before · sealed 2 years1 product");
  expect(screen.getByRole("button", { name: /Test Milk/ }).textContent).toContain("Use by · sealed 7 daysNot used");
});

test("with none yet, the page says what products do instead", async () => {
  show([]);
  expect(await screen.findByText("No shelf lives yet")).toBeTruthy();
});

test("a new one can't be saved with a taken name, no length or another's values", async () => {
  const user = userEvent.setup();
  const calls = show();
  await screen.findByRole("button", { name: /Test Tins/ });
  await user.click(screen.getByRole("button", { name: "Add a shelf life" }));
  const save = screen.getByRole("button", { name: "Save" });
  const name = screen.getByLabelText(/^Name/);
  await user.type(name, "test tins");
  expect(screen.getByText("You already have a shelf life with this name.")).toBeTruthy();
  expect(save).toHaveProperty("disabled", true);
  await user.clear(name);
  await user.type(name, "Test Jars");
  expect(screen.getByText("Finish the values.")).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Use by" }));
  await user.type(screen.getByLabelText("Sealed"), "7");
  await user.click(within(screen.getByRole("group", { name: "Unit of Sealed" })).getByRole("button", { name: "days" }));
  expect(screen.getByText("Test Milk already has these values")).toBeTruthy();
  expect(save).toHaveProperty("disabled", true);
  await user.type(screen.getByLabelText("Opened"), "3");
  await user.click(save);
  expect(await screen.findByText("Test Jars is saved.")).toBeTruthy();
  expect(calls.find((call) => call.path === "createShelfLife")?.input).toMatchObject({ name: "Test Jars", date_type: "use_by", sealed: { amount: 7, unit: "day" }, opened: { amount: 3, unit: "day" } });
});

test("an edit is checked against the version it was typed over, and lists the products it is for", async () => {
  const user = userEvent.setup();
  const calls = show();
  await user.click(await screen.findByRole("button", { name: /Test Tins/ }));
  expect((await screen.findByRole("link", { name: /^Test Beans/ })).getAttribute("href")).toBe(`/foods/${BEANS}`);
  expect(screen.getByRole("button", { name: "Save" })).toHaveProperty("disabled", true);
  await user.type(screen.getByLabelText("Opened"), "3");
  await user.click(screen.getByRole("button", { name: "Save" }));
  expect(await screen.findByText("Test Tins is saved.")).toBeTruthy();
  expect(calls.find((call) => call.path === "updateShelfLife")?.input).toMatchObject({ id: TINS, expected_updated_at: VERSION, sealed: { amount: 2, unit: "year" }, opened: { amount: 3, unit: "day" } });
});

test("deleting one that products use waits for what they use instead", async () => {
  const user = userEvent.setup();
  const calls = show();
  await user.click(await screen.findByRole("button", { name: /Test Tins/ }));
  await user.click(screen.getByRole("button", { name: "Delete" }));
  const yes = screen.getByRole("button", { name: "Yes, delete Test Tins" });
  expect(yes).toHaveProperty("disabled", true);
  await user.click(screen.getByRole("radio", { name: "Another shelf life" }));
  expect(yes).toHaveProperty("disabled", true);
  await user.click(screen.getByRole("button", { name: "Choose a shelf life" }));
  await user.click(screen.getByRole("option", { name: /Test Milk/ }));
  await user.click(yes);
  expect(await screen.findByText("Test Tins is deleted. 1 product now uses Test Milk.")).toBeTruthy();
  expect(calls.find((call) => call.path === "deleteShelfLife")?.input).toEqual({ id: TINS, replace: { kind: "shelf_life", shelf_life_id: MILK_LIFE } });
});

test("deleting one that nothing uses only confirms", async () => {
  const user = userEvent.setup();
  const calls = show();
  await user.click(await screen.findByRole("button", { name: /Test Milk/ }));
  await user.click(screen.getByRole("button", { name: "Delete" }));
  expect(screen.queryByRole("radio")).toBeNull();
  await user.click(screen.getByRole("button", { name: "Yes, delete Test Milk" }));
  expect(await screen.findByText("Test Milk is deleted.")).toBeTruthy();
  expect(calls.find((call) => call.path === "deleteShelfLife")?.input).toEqual({ id: MILK_LIFE, replace: null });
});
