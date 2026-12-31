// The scan screen in a DOM, against a small stand-in for the APIs. The camera can't run here (the test browser has none and is not on a
// secure address), which is the case the typed barcode is for: it takes the same path a scanned one does.
import { createORPCClient, ORPCError, type ClientContext, type ClientLink } from "@orpc/client";
import type { ContractRouterClient } from "@orpc/contract";
import { createTanstackQueryUtils } from "@orpc/tanstack-query";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { PackageId } from "@gramstock/shared/ids";
import { catalogContract } from "@gramstock/catalog-contract/routes";
import { stockContract } from "@gramstock/stock-contract/routes";
import { StockApiProvider, type StockApi } from "../src/api.tsx";
import type { ScannerState } from "@gramstock/shared/scanner";
import type { Locale } from "../src/messages.ts";
import { ScanView } from "../src/scan-view.tsx";

beforeEach(() => {
  vi.stubGlobal("isSecureContext", false);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const MILK = "01900000-0000-7000-8000-000000000001";
const RICE = "01900000-0000-7000-8000-000000000003";
const SEALED = "01900000-0000-7000-8000-0000000000a1";
const OPENED = "01900000-0000-7000-8000-0000000000a2";
const SCAN = "01900000-0000-7000-8000-0000000000b1";
const NOW = "2026-12-24T10:10:00.000Z";

function packageLine(id: string, addedAt: string, canUndo: boolean) {
  return { kind: "package", package: { id, product_id: MILK, size: 1000, date: "2026-12-27" }, added_at: addedAt, date_type: "use_by", can_undo: canUndo };
}

/** Barcodes the stand-in knows: a 1 L milk, a 750 ml bottle of it (another product), loose rice by weight. */
const MILK_CODE = "4000000000001";
const BOTTLE_CODE = "4000000000002";
const RICE_CODE = "4000000000003";

function match(code: string) {
  const loose = code === RICE_CODE;
  const id = loose ? RICE : MILK;
  return {
    barcode: { barcode: code, product_id: id },
    product: { kind: "product", food: { id, name: loose ? "Test Rice" : "Test Milk 1 L", measure: loose ? "g" : "ml" }, product: { brand: null, package_size: loose ? null : code === BOTTLE_CODE ? 750 : 1000, loose } },
  };
}

function fakeHost(options: { dateType?: "best_before" | "none"; sealedDays?: number; refuseScanIn?: string; milkHasBarcode?: boolean; phone?: Partial<ScannerState>; recent?: unknown[] } = {}) {
  let recent = options.recent ?? [];
  let phone: ScannerState = { mode: "in", waiting: [], results: [], ...options.phone };
  const scanner: StockApi["scanner"] = {
    address: () => Promise.resolve({ can_change: false, created_at: null }),
    newAddress: () => Promise.reject(new Error("not used")),
    state: () => Promise.resolve(phone),
    setMode: (mode) => {
      phone = { ...phone, mode };
      return Promise.resolve(phone);
    },
    dismiss: (id) => {
      phone = { ...phone, waiting: phone.waiting.filter((scan) => scan.id !== id) };
      return Promise.resolve(phone);
    },
  };
  /** A change made elsewhere: another screen, or a scan from a phone. The screen sees it the next time it asks. */
  const elsewhere = (change: (state: ScannerState) => ScannerState) => {
    phone = change(phone);
  };
  const calls: { path: string; input: unknown }[] = [];
  const link: ClientLink<ClientContext> = {
    call: (path, input) => {
      const name = path.join(".");
      calls.push({ path: name, input });
      switch (name) {
        case "listFoods":
          return Promise.resolve([{ kind: "product", food: { id: MILK, name: "Test Milk", measure: "ml" }, product: { brand: "Testco", package_size: 1000, loose: false } }]);
        case "setBarcode":
          return Promise.resolve({ barcode: UNKNOWN, product_id: MILK });
        case "listAllBarcodes":
          return Promise.resolve((options.milkHasBarcode === true ? [{ barcode: MILK_CODE, product_id: MILK }] : []));
        case "recordUnknownScan":
          recent = [{ kind: "unknown", id: SCAN, barcode: UNKNOWN, scanned_at: NOW }, ...recent];
          return Promise.resolve(null);
        case "recentScans":
          return Promise.resolve({ now: NOW, items: recent });
        case "getFoods":
          return Promise.resolve([{ kind: "product", food: { id: MILK, name: "Test Milk", measure: "ml" }, product: { brand: "Testco", package_size: 1000, loose: false } }]);
        case "undoAdd":
          recent = [];
          return Promise.resolve({ id: SEALED });
        case "householdSettings":
          return Promise.resolve({ reminder_time: null, printed_date_order: "dmy", expiring_soon_days: 7, updated_at: null });
        case "effectiveShelfLife":
          return Promise.resolve({
            food_id: MILK,
            pick: "own",
            date_type: options.dateType ?? "best_before",
            shelf_life: { sealed_days: options.sealedDays ?? null, frozen_days: null, usually_frozen: false },
            updated_at: null,
          });
        case "findByBarcode": {
          const code = typeof input === "object" && input !== null && "barcode" in input ? String(input.barcode) : "";
          return Promise.resolve([MILK_CODE, BOTTLE_CODE, RICE_CODE].includes(code) ? match(code) : null);
        }
        case "scanIn": {
          if (options.refuseScanIn !== undefined) {
            return Promise.reject(new ORPCError("REFUSED", { defined: true, status: 422, data: { code: options.refuseScanIn, product_id: MILK } }));
          }
          const given = typeof input === "object" && input !== null ? { ...input } : {};
          const barcode = "barcode" in given ? given.barcode : null;
          const missing =
            barcode === RICE_CODE && (!("amount" in given) || given.amount === null)
              ? "amount_required"
              : options.dateType !== "none" && options.sealedDays === undefined && (!("date" in given) || given.date === null)
                ? "date_required"
                : null;
          if (missing !== null) {
            return Promise.reject(new ORPCError("REFUSED", { defined: true, status: 422, data: { code: missing, product_id: MILK } }));
          }
          const id = "id" in given ? String(given.id) : "";
          recent = [packageLine(id, NOW, true), ...recent];
          return Promise.resolve({ id });
        }
        case "scanOut":
          return Promise.resolve({ id: SEALED, remaining: 300 });
        case "listPackages":
          return Promise.resolve([
            { id: OPENED, product_id: MILK, size: 1000, remaining: 400, opened_at: "2026-12-20T10:00:00.000Z", frozen: false, removed_at: null },
            { id: SEALED, product_id: MILK, size: 1000, remaining: 1000, opened_at: null, frozen: false, removed_at: null },
          ]);
        case "openPackage":
          return Promise.resolve({ id: SEALED });
        case "expiryList":
          return Promise.resolve({ today: "2026-12-22", items: [] });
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
  return { api, calls, elsewhere };
}

function show(api: StockApi, locale: Locale = "en", initialBarcode?: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <StockApiProvider api={api}>
        <ScanView locale={locale} wasmUrl="/zxing-wasm/reader.wasm" initialBarcode={initialBarcode} />
      </StockApiProvider>
    </QueryClientProvider>,
  );
}

async function typeBarcode(code: string) {
  await userEvent.type(screen.getByLabelText("Type a barcode"), code);
  await userEvent.click(screen.getByRole("button", { name: "Look up" }));
}

function inputOf(calls: { path: string; input: unknown }[], path: string): Record<string, unknown> {
  const call = calls.findLast((candidate) => candidate.path === path);
  return typeof call?.input === "object" && call.input !== null ? { ...call.input } : {};
}

test("on an address that is not secure it says why the camera can't start, and a typed barcode still works", async () => {
  const { api } = fakeHost();
  show(api);
  expect((await screen.findByRole("status")).textContent).toContain("secure address");
  expect(screen.getByLabelText("Type a barcode")).toBeTruthy();
});

test("a known barcode asks for the date, adds one package with it, and is ready for the next", async () => {
  const { api, calls } = fakeHost();
  show(api);
  await typeBarcode(MILK_CODE);
  await userEvent.type(await screen.findByLabelText(/^Date on the package/), "150327");
  expect(await screen.findByText("Read as Mar 15, 2027.")).toBeTruthy();
  await userEvent.click(screen.getByRole("button", { name: "Add" }));
  expect(await screen.findByText("1 package added")).toBeTruthy();
  const sent = inputOf(calls, "scanIn");
  expect(sent["barcode"]).toBe(MILK_CODE);
  expect(sent["date"]).toBe("2027-03-15");
  expect(sent["id"]).toBeDefined();
  // The entry is gone and the box is free for the next barcode.
  expect(screen.queryByLabelText(/^Date on the package/)).toBeNull();
  expect(screen.getByLabelText("Type a barcode")).toHaveProperty("disabled", false);
});

test("each barcode scan adds one package, and a loose product asks for the amount", async () => {
  const { api, calls } = fakeHost({ sealedDays: 7 });
  show(api);
  await typeBarcode(BOTTLE_CODE);
  expect(await screen.findByText("1 package added")).toBeTruthy();
  expect(inputOf(calls, "scanIn")["id"]).toBeDefined();

  await typeBarcode(RICE_CODE);
  await userEvent.type(await screen.findByLabelText(/^Amount in g/), "750");
  await userEvent.click(screen.getByRole("button", { name: "Add" }));
  expect(await screen.findByText("2 packages added")).toBeTruthy();
  expect(inputOf(calls, "scanIn")["amount"]).toBe(750);
});

test("a refusal keeps the entry open, so the date can be typed and Add pressed again", async () => {
  const { api } = fakeHost();
  show(api);
  await typeBarcode(MILK_CODE);
  await screen.findByLabelText(/^Date on the package/);
  await userEvent.click(screen.getByRole("button", { name: "Add" }));
  expect(await screen.findByText("Type the date from the package.")).toBeTruthy();
  expect(screen.getByLabelText(/^Date on the package/)).toBeTruthy();
});

test("D1: a refusal that typing can't help is named, with no entry", async () => {
  const { api } = fakeHost({ refuseScanIn: "food_not_stocked" });
  show(api);
  await typeBarcode(MILK_CODE);
  expect(await screen.findByText(new RegExp(MILK_CODE))).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Add" })).toBeNull();
});

test("D1: a scan that needs nothing typed is added at once", async () => {
  for (const options of [{ dateType: "none" as const }, { sealedDays: 7 }]) {
    const { api, calls } = fakeHost(options);
    show(api);
    await typeBarcode(MILK_CODE);
    expect(await screen.findByText("1 package added")).toBeTruthy();
    expect(inputOf(calls, "scanIn")["date"]).toBeNull();
    expect(screen.queryByRole("button", { name: "Add" })).toBeNull();
    cleanup();
  }
});

const UNKNOWN = "4999999999999";

async function openPanel() {
  await typeBarcode(UNKNOWN);
  expect(await screen.findByText(`Unknown barcode ${UNKNOWN}`)).toBeTruthy();
  await userEvent.click(screen.getByRole("button", { name: "Add it as a food" }));
}

test("an unknown barcode can be given to a product the household has, found by name or brand", async () => {
  const { api, calls } = fakeHost();
  show(api);
  await openPanel();
  const attach = screen.getByRole("button", { name: "Add barcode to this product" });
  expect(attach).toHaveProperty("disabled", true);
  // Opening the panel does not open the list.
  expect(screen.queryByRole("listbox")).toBeNull();

  await userEvent.type(screen.getByRole("combobox", { name: "Product" }), "testco");
  expect((await screen.findAllByRole("option")).map((option) => option.textContent)).toEqual(["Test Milk - 1 L - (Testco)"]);
  await userEvent.keyboard("{Enter}");
  expect(screen.queryByRole("listbox")).toBeNull();
  expect(screen.getByText("Scanning this barcode will add 1 L to stock.")).toBeTruthy();
  await userEvent.click(attach);
  expect(await screen.findByText("Barcode added to Test Milk - 1 L - (Testco). Scan it again to add 1 L to stock.")).toBeTruthy();
  expect(inputOf(calls, "setBarcode")).toEqual({ barcode: UNKNOWN, product_id: MILK });
  await userEvent.click(screen.getByRole("button", { name: "Done" }));
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("a product that has a barcode is shown but can't be given another (B3)", async () => {
  const { api, calls } = fakeHost({ milkHasBarcode: true });
  show(api);
  await openPanel();
  await userEvent.type(screen.getByRole("combobox", { name: "Product" }), "testco");
  const option = await screen.findByRole("option");
  expect(option.textContent).toContain("Already has a barcode");
  expect(option.getAttribute("aria-disabled")).toBe("true");
  await userEvent.click(option);
  await userEvent.keyboard("{Enter}");
  expect(screen.getByRole("button", { name: "Add barcode to this product" })).toHaveProperty("disabled", true);
  expect(calls.some((call) => call.path === "setBarcode")).toBe(false);
});

test("the product list says when nothing matches, and Escape closes the list before the panel", async () => {
  const { api } = fakeHost();
  show(api);
  await openPanel();
  await userEvent.type(screen.getByRole("combobox", { name: "Product" }), "zzz");
  expect(await screen.findByText("No product matches. Create it above.")).toBeTruthy();
  await userEvent.keyboard("{Escape}");
  expect(screen.queryByRole("listbox")).toBeNull();
  expect(screen.getByRole("dialog")).toBeTruthy();
  await userEvent.keyboard("{Escape}");
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("a new product for an unknown barcode comes back to scanning only when it was being scanned in", async () => {
  const { api } = fakeHost();
  show(api);
  await openPanel();
  expect(screen.getByRole("link", { name: "Create a new product" }).getAttribute("href")).toBe(`/foods/new?barcode=${UNKNOWN}&back=scan`);
  await userEvent.click(screen.getByRole("button", { name: "Close" }));
  await userEvent.click(screen.getByRole("button", { name: "Consume" }));
  await typeBarcode(UNKNOWN);
  expect(await screen.findByText(`Unknown barcode ${UNKNOWN}.`)).toBeTruthy();
  // The screen's own log is above the last hour's list, which still has the scan-in.
  const [newest] = screen.getAllByRole("button", { name: "Add it as a food" });
  if (newest === undefined) {
    throw new Error("no line for the second scan");
  }
  await userEvent.click(newest);
  expect(screen.getByRole("link", { name: "Create a new product" }).getAttribute("href")).toBe(`/foods/new?barcode=${UNKNOWN}`);
});

test("a barcode the screen was opened with is scanned in, asking for its date", async () => {
  const { api } = fakeHost();
  show(api, "en", MILK_CODE);
  expect(await screen.findByLabelText(/^Date on the package/)).toBeTruthy();
});

test("a barcode with a space in it is refused before anything is sent", async () => {
  const { api, calls } = fakeHost();
  show(api);
  await typeBarcode("12 34");
  expect((await screen.findByRole("alert")).textContent).toContain("without spaces");
  expect(calls.some((call) => call.path === "findByBarcode")).toBe(false);
});

test("bin takes out the next package as thrown away", async () => {
  const { api, calls } = fakeHost();
  show(api);
  await userEvent.click(screen.getByRole("button", { name: "Bin" }));
  await typeBarcode(MILK_CODE);
  expect(await screen.findByText("Binned a package of Test Milk 1 L - 1 L, with 300 mL left in it.")).toBeTruthy();
  const sent = inputOf(calls, "scanOut");
  expect(sent["product_id"]).toBe(MILK);
  expect(sent["removed_as"]).toBe("binned");
});

test("open opens the first sealed package, not the one already open", async () => {
  const { api, calls } = fakeHost();
  show(api);
  await userEvent.click(screen.getByRole("button", { name: "Open" }));
  await typeBarcode(MILK_CODE);
  expect(await screen.findByText("Opened a package of Test Milk 1 L - 1 L.")).toBeTruthy();
  expect(inputOf(calls, "openPackage")["package_id"]).toBe(SEALED);
});

test("reads in Dutch", async () => {
  const { api } = fakeHost();
  show(api, "nl");
  expect(await screen.findByRole("button", { name: "Verbruiken" })).toBeTruthy();
  expect(screen.getByText(/beveiligd adres/)).toBeTruthy();
});

test("while the camera waits for the person's answer it says so, and a refusal is named", async () => {
  vi.stubGlobal("isSecureContext", true);
  let refuse: (error: unknown) => void = () => undefined;
  vi.stubGlobal("navigator", { mediaDevices: { getUserMedia: () => new Promise((_resolve, reject) => { refuse = reject; }) } });
  const { api } = fakeHost();
  show(api);
  expect((await screen.findByText(/Waiting for camera permission/)).textContent).toContain("allow the camera");
  refuse(new DOMException("no", "NotAllowedError"));
  expect((await screen.findByText(/camera was not allowed/)).textContent).toContain("type the barcode");
});

const PHONE_ID = PackageId.parse(SEALED);

test("a scan-in from a phone asks for its date here and adds it with the host's package IDs", async () => {
  const { api, calls } = fakeHost({ phone: { waiting: [{ id: "w1", barcode: MILK_CODE, package_id: PHONE_ID }] } });
  show(api);
  await userEvent.type(await screen.findByLabelText(/^Date on the package/), "150327");
  await userEvent.click(screen.getByRole("button", { name: "Add" }));
  expect(await screen.findByText("1 package added")).toBeTruthy();
  expect(inputOf(calls, "scanIn")["id"]).toEqual(PHONE_ID);
  expect(screen.queryByLabelText(/^Date on the package/)).toBeNull();
});

test("shows what phone scans did after it opened, and follows a mode chosen elsewhere", async () => {
  const before = { id: "r1", barcode: BOTTLE_CODE, mode: "open" as const, outcome: { kind: "opened" as const, product: { name: "Old scan", measure: "ml" as const, brand: null, size: null } } };
  const { api, elsewhere } = fakeHost({ phone: { results: [before] } });
  show(api);
  await screen.findByRole("button", { name: "Purchase", pressed: true });
  elsewhere((state) => ({ ...state, mode: "bin", results: [before, { id: "r2", barcode: MILK_CODE, mode: "bin", outcome: { kind: "taken_out", product: { name: "Test Milk", measure: "ml", brand: null, size: null }, remaining: 300, binned: true } }] }));
  expect(await screen.findByText(`Phone scan ${MILK_CODE}: Binned a package of Test Milk, with 300 mL left in it.`, undefined, { timeout: 3000 })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Bin", pressed: true })).toBeTruthy();
  expect(screen.queryByText(/Old scan/)).toBeNull();
});

test("lists each scan with its date and age, and counts the packages", async () => {
  show(fakeHost({ recent: [
    packageLine(SEALED, "2026-12-24T10:09:30.000Z", true),
    { kind: "unknown", id: SCAN, barcode: "4001234567890", scanned_at: "2026-12-24T10:07:00.000Z" },
    packageLine(OPENED, "2026-12-24T09:46:00.000Z", false),
  ] }).api);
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
  const { api, calls } = fakeHost({ recent: [packageLine(SEALED, "2026-12-24T10:09:30.000Z", true)] });
  show(api);
  await user.click(await screen.findByRole("button", { name: "Undo" }));
  expect(await screen.findByText("Nothing has been scanned in during the last hour.")).toBeDefined();
  expect(calls.find((call) => call.path === "undoAdd")?.input).toMatchObject({ package_id: SEALED });
});

test("an unknown barcode can be added as a food from the list", async () => {
  const user = userEvent.setup();
  show(fakeHost({ recent: [{ kind: "unknown", id: SCAN, barcode: "4001234567890", scanned_at: "2026-12-24T10:07:00.000Z" }] }).api);
  await user.click(await screen.findByRole("button", { name: "Add it as a food" }));
  expect((await screen.findByRole("link", { name: "Create a new product" })).getAttribute("href")).toBe("/foods/new?barcode=4001234567890&back=scan");
});

test("a scan-in from a phone adds no line to the screen's own log", async () => {
  const { api, elsewhere } = fakeHost();
  show(api);
  await screen.findByText("Nothing has been scanned in during the last hour.");
  elsewhere((state) => ({ ...state, results: [{ id: "r1", barcode: MILK_CODE, mode: "in", outcome: { kind: "waiting", product: { name: "Test Milk", measure: "ml", brand: null, size: null } } }], waiting: [{ id: "w1", barcode: MILK_CODE, package_id: PHONE_ID }] }));
  expect(await screen.findByLabelText(/^Date on the package/, undefined, { timeout: 3000 })).toBeTruthy();
  expect(screen.queryByRole("heading", { name: "Other scans" })).toBeNull();
});
