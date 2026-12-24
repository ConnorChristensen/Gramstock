// The "scanned in, last hour" list (D16) in a DOM, against a small stand-in for the APIs.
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
import { idleScanner } from "./idle-scanner.ts";
import type { ScannerState } from "@gramstock/shared/scanner";
import { RecentView } from "../src/recent-view.tsx";

afterEach(cleanup);

const MILK = "01900000-0000-7000-8000-000000000001";
const FIRST = "01900000-0000-7000-8000-0000000000a1";
const SECOND = "01900000-0000-7000-8000-0000000000a2";
const SCAN = "01900000-0000-7000-8000-0000000000b1";

function packageLine(id: string, addedAt: string, canUndo: boolean) {
  return { kind: "package", package: { id, product_id: MILK, date: "2026-12-27" }, added_at: addedAt, date_type: "use_by", can_undo: canUndo };
}

function show(items: unknown[], scanner: StockApi["scanner"] = idleScanner) {
  const calls: { path: string; input: unknown }[] = [];
  let lines = items;
  const link: ClientLink<ClientContext> = {
    call: (path, input) => {
      const name = path.join(".");
      calls.push({ path: name, input });
      switch (name) {
        case "recentScans":
          return Promise.resolve({ now: "2026-12-24T10:10:00.000Z", items: lines });
        case "getFoods":
          return Promise.resolve([{ kind: "product", food: { id: MILK, name: "Test Milk", measure: "ml" }, product: { brand: "Testco", package_size: 1000, loose: false } }]);
        case "listFoods":
          return Promise.resolve([]);
        case "undoAdd":
          lines = [];
          return Promise.resolve({ id: FIRST });
        default:
          return Promise.reject(new Error(`unexpected call ${name}`));
      }
    },
  };
  const api: StockApi = {
    stock: createTanstackQueryUtils(createORPCClient<ContractRouterClient<typeof stockContract>>(link)),
    catalog: createTanstackQueryUtils(createORPCClient<ContractRouterClient<typeof catalogContract>>(link)),
    scanner,
  };
  render(
    <QueryClientProvider client={new QueryClient()}>
      <StockApiProvider api={api}>
        <RecentView locale="en" />
      </StockApiProvider>
    </QueryClientProvider>,
  );
  return calls;
}

test("lists each scan with its date and age, and counts the packages", async () => {
  show([
    packageLine(FIRST, "2026-12-24T10:09:30.000Z", true),
    { kind: "unknown", id: SCAN, barcode: "4001234567890", scanned_at: "2026-12-24T10:07:00.000Z" },
    packageLine(SECOND, "2026-12-24T09:46:00.000Z", false),
  ]);
  expect(await screen.findByText("2 packages added")).toBeDefined();
  const [first, unknown, second] = screen.getAllByRole("listitem").map((line) => line.textContent);
  expect(first).toContain("Test Milk - 1 L - (Testco)Use by Dec 27, 2026Just nowUndo");
  expect(unknown).toContain("Unknown barcode 4001234567890Not in stock yet3 min agoAdd it as a food");
  // Something happened to the older one since, so it can't be taken back.
  expect(second).toContain("24 min ago");
  expect(second).not.toContain("Undo");
});

test("Undo takes the package back, and the list is read again", async () => {
  const user = userEvent.setup();
  const calls = show([packageLine(FIRST, "2026-12-24T10:09:30.000Z", true)]);
  await user.click(await screen.findByRole("button", { name: "Undo" }));
  expect(await screen.findByText("Nothing has been scanned in during the last hour.")).toBeDefined();
  expect(calls.find((call) => call.path === "undoAdd")?.input).toMatchObject({ package_id: FIRST });
});

test("an unknown barcode can be added as a food from the list", async () => {
  const user = userEvent.setup();
  show([{ kind: "unknown", id: SCAN, barcode: "4001234567890", scanned_at: "2026-12-24T10:07:00.000Z" }]);
  await user.click(await screen.findByRole("button", { name: "Add it as a food" }));
  expect((await screen.findByRole("link", { name: "Create a new product" })).getAttribute("href")).toBe("/foods/new?barcode=4001234567890&back=scan");
});

test("the mode can be chosen for a phone, opening the list changes nothing, and waiting scans are pointed to", async () => {
  const user = userEvent.setup();
  let state: ScannerState = { mode: "open", waiting: [{ id: "w1", barcode: "4001234567890", ids: [] }], results: [] };
  const chosen: string[] = [];
  show([], {
    ...idleScanner,
    state: () => Promise.resolve(state),
    setMode: (mode) => {
      chosen.push(mode);
      state = { ...state, mode };
      return Promise.resolve(state);
    },
  });
  expect(await screen.findByRole("button", { name: "Open", pressed: true })).toBeDefined();
  expect(chosen).toEqual([]);
  await user.click(screen.getByRole("button", { name: "Consume" }));
  expect(await screen.findByRole("button", { name: "Consume", pressed: true })).toBeDefined();
  expect(chosen).toEqual(["out"]);
  expect(screen.getByRole("link", { name: /1 phone scan needs its date/ }).getAttribute("href")).toBe("/scan");
});
