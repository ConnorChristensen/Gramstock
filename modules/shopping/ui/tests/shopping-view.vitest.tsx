// The shopping screen in a DOM, against a small in-memory stand-in for the APIs: what it shows and what it sends.
import { createORPCClient, type ClientContext, type ClientLink } from "@orpc/client";
import type { ContractRouterClient } from "@orpc/contract";
import { createTanstackQueryUtils } from "@orpc/tanstack-query";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { catalogContract } from "@gramstock/catalog-contract/routes";
import { shoppingContract } from "@gramstock/shopping-contract/routes";
import { ShoppingApiProvider, type ShoppingApi } from "../src/api.tsx";
import { ShoppingView } from "../src/shopping-view.tsx";

afterEach(cleanup);

const uuid = (number: number) => `01900000-0000-7000-8000-${String(number).padStart(12, "0")}`;
const VERSION = "2026-12-30T09:00:00.000Z";
const ONIONS = uuid(1);

const food = { kind: "category", food: { id: ONIONS, name: "Test Onions", kind: "category", measure: "g" } };
const entry = (number: number, fields: object) => ({ id: uuid(number), food_id: null, free_text: null, amount: null, packages: null, origin: "manual", added_by: null, checked_at: null, checked_by: null, put_away_at: null, created_at: VERSION, updated_at: VERSION, ...fields });

function fakeHost(entries: object[]) {
  const writes: { path: string; input: Record<string, unknown> }[] = [];
  const link: ClientLink<ClientContext> = {
    call: (path, input) => {
      const name = path.join(".");
      const body: Record<string, unknown> = typeof input === "object" && input !== null ? Object.fromEntries(Object.entries(input)) : {};
      switch (name) {
        case "listEntries":
          return Promise.resolve(entries);
        case "getFoods":
        case "listFoods":
          return Promise.resolve([food]);
        case "personSettings":
          return Promise.resolve({ product_name_format: "{name}", updated_at: null });
        default:
          writes.push({ path: name, input: body });
          return Promise.resolve(entry(9, {}));
      }
    },
  };
  const api: ShoppingApi = {
    shopping: createTanstackQueryUtils(createORPCClient<ContractRouterClient<typeof shoppingContract>>(link), { path: ["shopping"] }),
    catalog: createTanstackQueryUtils(createORPCClient<ContractRouterClient<typeof catalogContract>>(link)),
  };
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ShoppingApiProvider api={api}>
        <ShoppingView locale="en" />
      </ShoppingApiProvider>
    </QueryClientProvider>,
  );
  return writes;
}

test("entries are listed under To buy and Ticked, ticked and cleared", async () => {
  const user = userEvent.setup();
  const writes = fakeHost([entry(2, { food_id: ONIONS, amount: 1200 }), entry(3, { free_text: "Test candles", checked_at: VERSION })]);
  await screen.findByText("Test Onions");
  expect(screen.getByText("1.2 kg")).toBeDefined();
  await user.click(screen.getByRole("checkbox", { name: "Tick off Test Onions" }));
  await user.click(screen.getByRole("checkbox", { name: "Untick Test candles" }));
  await user.click(screen.getByRole("button", { name: "Clear ticked" }));
  await waitFor(() => {
    expect(writes).toEqual([
      { path: "tickEntry", input: { id: uuid(2) } },
      { path: "untickEntry", input: { id: uuid(3) } },
      { path: "clearTicked", input: { ids: [uuid(3)] } },
    ]);
  });
});

test("a food is picked and given an amount, and anything else goes on as typed", async () => {
  const user = userEvent.setup();
  const writes = fakeHost([]);
  await screen.findByText("Nothing on the list");
  const box = screen.getByRole<HTMLInputElement>("combobox", { name: "Add a food or anything else" });
  await user.type(box, "oni");
  await user.click(await screen.findByRole("option", { name: /Test Onions/ }));
  await user.type(screen.getByRole("textbox", { name: "Amount (optional)" }), "0,5{Enter}");
  await waitFor(() => { expect(writes).toHaveLength(1); });
  await waitFor(() => { expect(box.value).toBe(""); });
  await user.type(box, "Test candles{Enter}");
  await waitFor(() => { expect(writes).toHaveLength(2); });
  expect(writes.map((write) => ({ ...write.input, id: undefined }))).toEqual([
    { food_id: ONIONS, amount: 0.5 },
    { free_text: "Test candles" },
  ]);
});

test("an entry is opened to change its amount or remove it", async () => {
  const user = userEvent.setup();
  const writes = fakeHost([entry(2, { food_id: ONIONS, amount: 700 })]);
  await user.click(await screen.findByRole("button", { name: "Change Test Onions" }));
  const amount = screen.getByRole("textbox", { name: "Amount (optional)" });
  await user.clear(amount);
  await user.type(amount, "900{Enter}");
  await waitFor(() => { expect(writes).toEqual([{ path: "updateEntry", input: { id: uuid(2), amount: 900, expected_updated_at: VERSION } }]); });
});
