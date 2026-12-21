// The expiry list in a DOM, against a stand-in for the APIs: grouped worst first, in the person's language, and refetched per window.
import { createORPCClient, type ClientContext, type ClientLink } from "@orpc/client";
import type { ContractRouterClient } from "@orpc/contract";
import { createTanstackQueryUtils } from "@orpc/tanstack-query";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { catalogContract } from "@gramstock/catalog-contract/routes";
import { stockContract } from "@gramstock/stock-contract/routes";
import { StockApiProvider, type StockApi } from "../src/api.tsx";
import { ExpiringView } from "../src/expiring-view.tsx";
import type { Locale } from "../src/messages.ts";

afterEach(cleanup);

const MILK = "01900000-0000-7000-8000-000000000001";
const RICE = "01900000-0000-7000-8000-000000000002";

function item(id: string, product: string, status: string, date: string, days_left: number) {
  return { package: { id, product_id: product, size: 1000, remaining: 1000, opened_at: null, frozen: false, date }, status, date_type: "best_before", days_left };
}

function show(locale: Locale, items: unknown[]) {
  const asked: unknown[] = [];
  const link: ClientLink<ClientContext> = {
    call: (path, input) => {
      switch (path.join(".")) {
        case "expiryList":
          asked.push(input);
          return Promise.resolve({ today: "2026-12-21", items });
        case "getFoods":
          return Promise.resolve([
            { kind: "product", food: { id: MILK, name: "Test Milk 1 L", measure: "ml" }, product: {} },
            { kind: "product", food: { id: RICE, name: "Test Rice", measure: "g" }, product: {} },
          ]);
        default:
          return Promise.reject(new Error(`unexpected call ${path.join(".")}`));
      }
    },
  };
  const api: StockApi = {
    stock: createTanstackQueryUtils(createORPCClient<ContractRouterClient<typeof stockContract>>(link)),
    catalog: createTanstackQueryUtils(createORPCClient<ContractRouterClient<typeof catalogContract>>(link)),
  };
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <StockApiProvider api={api}>
        <ExpiringView locale={locale} />
      </StockApiProvider>
    </QueryClientProvider>,
  );
  return asked;
}

test("lists the worst first, each with its food, date and days", async () => {
  show("en", [item("p1", RICE, "overdue", "2026-12-19", -2), item("p2", MILK, "expired", "2026-12-10", -11), item("p3", MILK, "expiring_soon", "2026-12-23", 2)]);
  const headings = (await screen.findAllByRole("heading", { level: 2 })).map((heading) => heading.textContent);
  expect(headings).toEqual(["Expired1", "Overdue1", "Expires soon1"]);
  expect(screen.getByText("Dec 10, 2026")).toBeTruthy();
  expect(screen.getByText("11 days ago")).toBeTruthy();
  expect(screen.getByText("in 2 days")).toBeTruthy();
});

test("says so when nothing is expiring, and asks again for a longer window", async () => {
  const asked = show("en", []);
  expect(await screen.findByText("Nothing is expiring")).toBeTruthy();
  await userEvent.click(screen.getByRole("button", { name: "30 days" }));
  await screen.findByText(/within 30 days/);
  expect(asked).toEqual([{ within_days: 7 }, { within_days: 30 }]);
});

test("speaks Dutch", async () => {
  show("nl", [item("p1", RICE, "overdue", "2026-12-19", -2)]);
  expect(await screen.findByRole("heading", { name: "Bijna op datum" })).toBeTruthy();
  expect(screen.getByText("eergisteren")).toBeTruthy();
  expect(screen.getByText("19 dec 2026")).toBeTruthy();
});
