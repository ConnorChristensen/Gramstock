// The stock view in a DOM, against a small in-memory stand-in for the APIs: what it shows, and what its buttons send.
import { createORPCClient, ORPCError, type ClientContext, type ClientLink } from "@orpc/client";
import type { ContractRouterClient } from "@orpc/contract";
import { createTanstackQueryUtils } from "@orpc/tanstack-query";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { catalogContract } from "@gramstock/catalog-contract/routes";
import { stockContract } from "@gramstock/stock-contract/routes";
import { StockApiProvider, type StockApi } from "../src/api.tsx";
import type { Locale } from "../src/messages.ts";
import { StockView } from "../src/stock-view.tsx";

afterEach(cleanup);

const MILK = "01900000-0000-7000-8000-000000000001";
const RICE = "01900000-0000-7000-8000-000000000002";

interface Pack {
  id: string;
  product_id: string;
  size: number;
  remaining: number;
  opened_at: string | null;
  frozen: boolean;
  date: string | null;
}

/** An in-memory stand-in for the host: the calls the view makes, and the changes its buttons ask for. */
function fakeHost(packs: Pack[], refuse: string | null = null) {
  const calls: { path: string; input: unknown }[] = [];
  const link: ClientLink<ClientContext> = {
    call: (path, input) => {
      const name = path.join(".");
      calls.push({ path: name, input });
      switch (name) {
        case "listPackages":
          return Promise.resolve(packs.map((pack) => ({ ...pack })));
        case "expiryList":
          return Promise.resolve({ today: "2026-12-21", items: [] });
        case "getFood": {
          const id = typeof input === "object" && input !== null && "id" in input ? String(input.id) : "";
          return Promise.resolve({ kind: "product", food: { id, name: id === MILK ? "Test Milk 1 L" : "Test Rice", measure: id === MILK ? "ml" : "g" }, product: {} });
        }
        case "effectiveShelfLife":
          return Promise.resolve({ date_type: { kind: "own", value: "best_before" } });
        case "stock.openPackage":
        case "openPackage": {
          if (refuse !== null) {
            return Promise.reject(new ORPCError("REFUSED", { defined: true, status: 422, data: { code: refuse, package_id: MILK } }));
          }
          const id = typeof input === "object" && input !== null && "package_id" in input ? String(input.package_id) : "";
          for (const pack of packs) {
            if (pack.id === id) {
              pack.opened_at = "2026-12-21T10:00:00.000Z";
            }
          }
          return Promise.resolve(null);
        }
        default:
          return Promise.reject(new Error(`unexpected call ${name}`));
      }
    },
  };
  const api: StockApi = {
    stock: createTanstackQueryUtils(createORPCClient<ContractRouterClient<typeof stockContract>>(link)),
    catalog: createTanstackQueryUtils(createORPCClient<ContractRouterClient<typeof catalogContract>>(link)),
  };
  return { api, calls };
}

function show(api: StockApi, locale: Locale) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <StockApiProvider api={api}>
        <StockView locale={locale} />
      </StockApiProvider>
    </QueryClientProvider>,
  );
}

const packs = (): Pack[] => [
  { id: "01900000-0000-7000-8000-0000000000a1", product_id: MILK, size: 1000, remaining: 1000, opened_at: null, frozen: false, date: "2027-01-15" },
  { id: "01900000-0000-7000-8000-0000000000a2", product_id: MILK, size: 1000, remaining: 1000, opened_at: null, frozen: true, date: "2027-03-21" },
  { id: "01900000-0000-7000-8000-0000000000a3", product_id: RICE, size: 500, remaining: 500, opened_at: null, frozen: false, date: null },
];

test("shows the sections, the products with their totals and each package's marks", async () => {
  const { api } = fakeHost(packs());
  show(api, "en");
  expect(await screen.findByRole("heading", { name: "In the cupboard and fridge" })).toBeTruthy();
  expect(screen.getByRole("heading", { name: "In the freezer" })).toBeTruthy();
  const freezer = within(screen.getByRole("heading", { name: "In the freezer" }).closest("section") ?? document.body);
  expect(freezer.getByText("1 L in 1 package")).toBeTruthy();
  expect(freezer.getByRole("button", { name: "Thaw a package of Test Milk 1 L" })).toBeTruthy();
  expect(screen.getByText("No date")).toBeTruthy();
  expect(screen.getByText("Best before Jan 15, 2027")).toBeTruthy();
});

test("shows the same in Dutch, with Dutch formats", async () => {
  const { api } = fakeHost(packs());
  show(api, "nl");
  expect(await screen.findByRole("heading", { name: "In de vriezer" })).toBeTruthy();
  const freezer = within(screen.getByRole("heading", { name: "In de vriezer" }).closest("section") ?? document.body);
  expect(freezer.getByText("1 l in 1 pak")).toBeTruthy();
  expect(screen.getByText("Ten minste houdbaar tot 15 jan 2027")).toBeTruthy();
});

test("opening a package sends the action with a movement ID and shows the package as opened", async () => {
  const { api, calls } = fakeHost(packs());
  show(api, "en");
  await userEvent.click(await screen.findByRole("button", { name: "Open a package of Test Rice" }));
  expect(await screen.findByText("Opened")).toBeTruthy();
  const sent = calls.find((call) => call.path === "openPackage")?.input;
  expect(sent).toMatchObject({ package_id: "01900000-0000-7000-8000-0000000000a3" });
  expect(sent).toHaveProperty("movement_id");
});

test("a refusal is shown as a message in the person's language, not as its code", async () => {
  const { api } = fakeHost(packs(), "package_already_open");
  show(api, "nl");
  await userEvent.click(await screen.findByRole("button", { name: "Een pak Test Rice openen" }));
  expect((await screen.findByRole("alert")).textContent).toBe("Dat pak is al open.");
});

test("with no packages it explains what to do instead of showing a blank page", async () => {
  const { api } = fakeHost([]);
  show(api, "en");
  expect(await screen.findByText("Nothing in stock yet")).toBeTruthy();
  expect(screen.getByText("Add a food and its first package, and it will show up here.")).toBeTruthy();
});
