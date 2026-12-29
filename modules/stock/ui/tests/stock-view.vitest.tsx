// The stock view in a DOM, against a small in-memory stand-in for the APIs: what it shows, and what its buttons send.
import { createORPCClient, ORPCError, type ClientContext, type ClientLink } from "@orpc/client";
import type { ContractRouterClient } from "@orpc/contract";
import { createTanstackQueryUtils } from "@orpc/tanstack-query";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { catalogContract } from "@gramstock/catalog-contract/routes";
import { stockContract } from "@gramstock/stock-contract/routes";
import { StockApiProvider, type StockApi } from "../src/api.tsx";
import { ExpiryLines } from "../src/attention.tsx";
import { FoodStock } from "../src/food-stock.tsx";
import { idleScanner } from "./idle-scanner.ts";
import type { Locale } from "../src/messages.ts";
import { SettingsView } from "../src/settings-view.tsx";
import { StockView } from "../src/stock-view.tsx";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

const MILK = "01900000-0000-7000-8000-000000000001";
const RICE = "01900000-0000-7000-8000-000000000002";
const LOOSE = "01900000-0000-7000-8000-000000000003";
const CATEGORY = "01900000-0000-7000-8000-000000000004";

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
function fakeHost(packs: Pack[], options: { grouped?: boolean; refuse?: string; statuses?: Record<string, string>; order?: "dmy" | "mdy"; names?: string } = {}) {
  const settings: { reminder_time: null; printed_date_order: "dmy" | "mdy"; expiring_soon_days: number; updated_at: string | null } = { reminder_time: null, printed_date_order: options.order ?? "dmy", expiring_soon_days: 7, updated_at: null };
  const calls: { path: string; input: unknown }[] = [];
  const link: ClientLink<ClientContext> = {
    call: (path, input) => {
      const name = path.join(".");
      calls.push({ path: name, input });
      switch (name) {
        case "listPackages":
          return Promise.resolve(packs.map((pack) => ({ ...pack })));
        case "expiryList":
          return Promise.resolve({
            today: "2026-12-21",
            items: packs.flatMap((pack) => {
              const status = options.statuses?.[pack.id];
              return status === undefined ? [] : [{ package: { id: pack.id }, status, date_type: "best_before", days_left: -3 }];
            }),
          });
        case "getFoods": {
          const ids: unknown[] = typeof input === "object" && input !== null && "ids" in input && Array.isArray(input.ids) ? input.ids : [];
          return Promise.resolve(
            ids.map((id) => ({ kind: "product", food: { id, name: id === MILK ? "Test Milk" : "Test Rice", measure: id === MILK ? "ml" : "g" }, product: { brand: id === MILK ? "Test Dairyco" : null, package_size: id === MILK ? 1000 : 500, loose: false } })),
          );
        }
        case "personSettings":
          return Promise.resolve({ product_name_format: options.names ?? "{name} - {amount} - ({brand})", updated_at: null });
        case "householdSettings":
          return Promise.resolve({ ...settings });
        case "updateHouseholdSettings": {
          const body = typeof input === "object" && input !== null ? input : {};
          if ("printed_date_order" in body && (body.printed_date_order === "dmy" || body.printed_date_order === "mdy")) {
            settings.printed_date_order = body.printed_date_order;
            settings.updated_at = "2026-12-21T10:00:00.000Z";
          }
          if ("expiring_soon_days" in body && typeof body.expiring_soon_days === "number") {
            settings.expiring_soon_days = body.expiring_soon_days;
          }
          return Promise.resolve({ ...settings });
        }
        case "listFoods":
          return Promise.resolve([
            { kind: "product", food: { id: MILK, name: "Test Milk", measure: "ml" }, product: { brand: "Test Dairyco", package_size: 1000, loose: false } },
            { kind: "product", food: { id: LOOSE, name: "Test Loose Rice", measure: "g" }, product: { brand: null, package_size: null, loose: true } },
            { kind: "category", food: { id: CATEGORY, name: "Test Dairy", measure: "ml" } },
          ]);
        case "densities":
          return Promise.resolve([]);
        case "listMemberships":
          return Promise.resolve(options.grouped === true ? [{ category_id: CATEGORY, member_id: MILK }] : []);
        case "addPackages": {
          if (options.refuse !== undefined) {
            return Promise.reject(new ORPCError("REFUSED", { defined: true, status: 422, data: { code: options.refuse, product_id: MILK } }));
          }
          const body = typeof input === "object" && input !== null ? input : {};
          const ids: unknown[] = "ids" in body && Array.isArray(body.ids) ? body.ids : [];
          const product = "product_id" in body ? String(body.product_id) : MILK;
          const amount = "amount" in body && typeof body.amount === "number" ? body.amount : 1000;
          const date = "date" in body && typeof body.date === "string" ? body.date : null;
          for (const id of ids) {
            packs.push({ id: String(id), product_id: product, size: amount, remaining: amount, opened_at: null, frozen: false, date });
          }
          return Promise.resolve(ids.map((id) => ({ id })));
        }
        case "effectiveShelfLife":
          return Promise.resolve({ pick: "own", date_type: "best_before", shelf_life: { sealed_days: null, frozen_days: 90, usually_frozen: false }, updated_at: null });
        case "openPackage": {
          if (options.refuse !== undefined) {
            return Promise.reject(new ORPCError("REFUSED", { defined: true, status: 422, data: { code: options.refuse, package_id: MILK } }));
          }
          const id = typeof input === "object" && input !== null && "package_id" in input ? String(input.package_id) : "";
          for (const pack of packs) {
            if (pack.id === id) {
              pack.opened_at = "2026-12-21T10:00:00.000Z";
            }
          }
          return Promise.resolve(null);
        }
        case "setPackageAmount":
        case "setPackageDate": {
          const body = typeof input === "object" && input !== null ? input : {};
          for (const pack of packs) {
            if ("package_id" in body && pack.id === body.package_id) {
              pack.remaining = "amount" in body && typeof body.amount === "number" ? body.amount : pack.remaining;
              pack.date = "date" in body && typeof body.date === "string" ? body.date : pack.date;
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
    scanner: idleScanner,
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

const MILK_FRESH = "01900000-0000-7000-8000-0000000000a1";
const MILK_FROZEN = "01900000-0000-7000-8000-0000000000a2";
const RICE_PACK = "01900000-0000-7000-8000-0000000000a3";

const packs = (): Pack[] => [
  { id: MILK_FRESH, product_id: MILK, size: 1000, remaining: 1000, opened_at: null, frozen: false, date: "2027-01-15" },
  { id: MILK_FROZEN, product_id: MILK, size: 1000, remaining: 1000, opened_at: null, frozen: true, date: "2027-03-21" },
  { id: RICE_PACK, product_id: RICE, size: 500, remaining: 500, opened_at: null, frozen: false, date: null },
];

const row = (name: RegExp | string) => screen.findByRole("button", { name: typeof name === "string" ? `Show details of ${name}` : name });

test("shows one table with a row per food, its amount and how far away its next date is, and marks what is frozen", async () => {
  const { api } = fakeHost(packs());
  show(api, "en");
  await row("Test Milk - 1 L - (Test Dairyco)");
  expect(screen.getAllByRole("table")).toHaveLength(1);
  expect(screen.getByText("2 L")).toBeTruthy();
  expect(screen.getByText("in 25 days")).toBeTruthy();
  expect(screen.getByText("Never expires")).toBeTruthy();
  expect(screen.getByText("some frozen")).toBeTruthy();
  expect(screen.queryByRole("button", { name: /Open a package/ })).toBeNull();
});

test("shows the same in Dutch, with Dutch formats", async () => {
  const { api } = fakeHost(packs());
  show(api, "nl");
  await screen.findByRole("button", { name: /Details van Test Milk/ });
  expect(screen.getByText("2 l")).toBeTruthy();
  expect(screen.getByText("over 25 dagen")).toBeTruthy();
});

test("D13: products are grouped under their category; More detail goes down to a row per product with brand and size", async () => {
  screenWidth(true);
  const { api } = fakeHost(packs(), { grouped: true });
  show(api, "en");
  await row("Test Dairy");
  expect(screen.queryByRole("button", { name: /Test Milk/ })).toBeNull();
  expect(screen.getByRole("button", { name: "Broader" }).hasAttribute("disabled")).toBe(true);
  await userEvent.click(screen.getByRole("button", { name: "More detail" }));
  await row("Test Milk");
  expect(screen.getByRole("columnheader", { name: "Brand" })).toBeTruthy();
  expect(screen.getByRole("columnheader", { name: "Remaining" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "More detail" }).hasAttribute("disabled")).toBe(true);
});

test("D13: the level of grouping is still the one chosen after leaving the view and coming back", async () => {
  screenWidth(true);
  const { api } = fakeHost(packs(), { grouped: true });
  show(api, "en");
  await userEvent.click(await screen.findByRole("button", { name: "More detail" }));
  cleanup();
  show(api, "en");
  await row("Test Milk");
  expect(screen.getByRole("button", { name: "More detail" }).hasAttribute("disabled")).toBe(true);
});

test("D13: a category's details list its products, and a product there opens its packages with a way back", async () => {
  screenWidth(true);
  const { api } = fakeHost(packs(), { grouped: true });
  show(api, "en");
  await userEvent.click(await row("Test Dairy"));
  const panel = within(await screen.findByRole("complementary", { name: "Test Dairy" }));
  expect(panel.getByText("2 L in 2 packages")).toBeTruthy();
  expect(panel.getByRole("link", { name: "Open this category" }).getAttribute("href")).toBe(`/foods/${CATEGORY}`);
  await userEvent.click(panel.getByRole("button", { name: /Test Milk - 1 L/ }));
  const product = within(await screen.findByRole("complementary", { name: "Test Milk - 1 L - (Test Dairyco)" }));
  expect(product.getAllByRole("button", { name: /Open a package/ })).toHaveLength(2);
  await userEvent.click(product.getByRole("button", { name: "Test Dairy" }));
  expect(await screen.findByRole("complementary", { name: "Test Dairy" })).toBeTruthy();
});

/** Makes the screen count as wide (a desktop) or not (a phone), whatever size the test browser's window is. */
function screenWidth(wide: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: wide, media: query, addEventListener: () => undefined, removeEventListener: () => undefined }));
}

test("choosing a food shows its packages over the list on a small screen, with what the date means and their actions", async () => {
  screenWidth(false);
  const { api } = fakeHost(packs());
  show(api, "en");
  await userEvent.click(await row(/Show details of Test Milk/));
  expect(await screen.findByText("Best before Mar 21, 2027")).toBeTruthy();
  expect(screen.getByText("in 3 months")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Thaw a package of Test Milk" })).toBeTruthy();
  expect(screen.getByRole("dialog", { name: "Test Milk - 1 L - (Test Dairyco)" })).toBeTruthy();
  await userEvent.click(screen.getByRole("button", { name: "Close details" }));
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("C11: a worked-out date says it is estimated, in the table and on the package", async () => {
  screenWidth(false);
  const { api } = fakeHost(packs().map((pack) => (pack.id === MILK_FROZEN || pack.id === MILK_FRESH ? { ...pack, date_origin: "default" as const } : pack)));
  show(api, "en");
  await row(/Show details of Test Milk/);
  expect(screen.getByText("in 25 days, est.")).toBeTruthy();
  await userEvent.click(await row(/Show details of Test Milk/));
  expect(await screen.findByText("Best before Mar 21, 2027, estimated")).toBeTruthy();
});

test("on a wide screen the details sit in a panel beside the list, and the list stays", async () => {
  screenWidth(true);
  const { api } = fakeHost(packs());
  show(api, "en");
  await userEvent.click(await row(/Show details of Test Milk/));
  const panel = await screen.findByRole("complementary", { name: "Test Milk - 1 L - (Test Dairyco)" });
  expect(within(panel).getByRole("button", { name: "Thaw a package of Test Milk" })).toBeTruthy();
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.getByRole("button", { name: "Show details of Test Rice - 500 g" })).toBeTruthy();
});

test("D18: the amount left is changed on the package's card, saying what a full one holds", async () => {
  screenWidth(false);
  const { api, calls } = fakeHost(packs());
  show(api, "en");
  await userEvent.click(await row(/Show details of Test Rice/));
  await userEvent.click(await screen.findByRole("button", { name: /^Change amount: Sealed/ }));
  const box = screen.getByRole("textbox", { name: "Amount left" });
  await userEvent.clear(box);
  await userEvent.type(box, "600");
  expect(screen.getByText("This package holds 500 g at most.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Save amount" })).toHaveProperty("disabled", true);
  await userEvent.clear(box);
  await userEvent.type(box, "300");
  expect(screen.getByText("A full package is 500 g. This package will show as opened.")).toBeTruthy();
  await userEvent.click(screen.getByRole("button", { name: "Save amount" }));
  expect(await screen.findByText("Amount changed")).toBeTruthy();
  expect(calls.find((call) => call.path === "setPackageAmount")?.input).toMatchObject({ package_id: RICE_PACK, amount: 300 });
  expect(await screen.findByText("300 g of 500 g")).toBeTruthy();
});

test("D18: a date is changed as printed, and Escape cancels the edit without closing the sheet", async () => {
  screenWidth(false);
  const { api, calls } = fakeHost(packs());
  show(api, "en");
  await userEvent.click(await row(/Show details of Test Milk/));
  const [first] = await screen.findAllByRole("button", { name: /^Change date/ });
  await userEvent.click(first ?? expect.unreachable("no dated package"));
  await screen.findByRole("textbox", { name: "Best before date, as printed" });
  await userEvent.keyboard("{Escape}");
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(screen.getByRole("dialog")).toBeTruthy();

  const [again] = screen.getAllByRole("button", { name: /^Change date/ });
  await userEvent.click(again ?? expect.unreachable("no dated package"));
  const box = await screen.findByRole("textbox", { name: "Best before date, as printed" });
  await userEvent.clear(box);
  await userEvent.type(box, "30-12-26{Enter}");
  expect(await screen.findByText("Date changed")).toBeTruthy();
  expect(calls.find((call) => call.path === "setPackageDate")?.input).toMatchObject({ date: "2026-12-30" });
});

test("opening a package sends the action with a movement ID and the row then shows it as open", async () => {
  const { api, calls } = fakeHost(packs());
  show(api, "en");
  await userEvent.click(await screen.findByRole("button", { name: /Show details of Test Rice/ }));
  await userEvent.click(await screen.findByRole("button", { name: "Open a package of Test Rice" }));
  expect((await screen.findAllByText("1 open")).length).toBeGreaterThan(0);
  expect(screen.getByText("Package opened")).toBeTruthy();
  const sent = calls.find((call) => call.path === "openPackage")?.input;
  expect(sent).toMatchObject({ package_id: RICE_PACK });
  expect(sent).toHaveProperty("movement_id");
});

test("a refusal is shown as a message in the person's language, not as its code", async () => {
  const { api } = fakeHost(packs(), { refuse: "package_already_open" });
  show(api, "nl");
  await userEvent.click(await screen.findByRole("button", { name: /Details van Test Rice.* tonen/ }));
  await userEvent.click(await screen.findByRole("button", { name: "Een pak Test Rice openen" }));
  expect((await screen.findByRole("alert")).textContent).toBe("Dat pak is al open.");
});

test("the search box narrows the list by name or brand, ignoring case, and says so when nothing matches", async () => {
  const { api } = fakeHost(packs());
  show(api, "en");
  await row(/Show details of Test Rice/);
  const box = screen.getByRole("searchbox", { name: "Search stock" });
  await userEvent.type(box, "DAIRYCO");
  expect(screen.getByRole("button", { name: /Test Milk/ })).toBeTruthy();
  expect(screen.queryByRole("button", { name: /Test Rice/ })).toBeNull();
  await userEvent.clear(box);
  await userEvent.type(box, "zzz");
  expect(await screen.findByText("No food matches")).toBeTruthy();
  await userEvent.click(screen.getByRole("button", { name: "Clear search and filters" }));
  expect(await row(/Show details of Test Rice/)).toBeTruthy();
});

test("a status filter keeps only the foods in that state and shows how many there are", async () => {
  const { api } = fakeHost(packs(), { statuses: { [MILK_FRESH]: "expired" } });
  show(api, "en");
  const filter = await screen.findByRole("button", { name: /^Expired/ });
  expect(filter.textContent).toBe("Expired1");
  expect(screen.getByRole("button", { name: /^All/ }).textContent).toBe("All2");
  await userEvent.click(filter);
  expect(screen.getByRole("button", { name: /Test Milk/ })).toBeTruthy();
  expect(screen.queryByRole("button", { name: /Test Rice/ })).toBeNull();
});

test("with no packages it explains what to do and offers both ways to add", async () => {
  const { api } = fakeHost([]);
  show(api, "en");
  expect(await screen.findByText("Nothing in stock yet")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Start scanning in" }).getAttribute("href")).toBe("/scan");
  expect(screen.getByRole("button", { name: "Add package by hand" })).toBeTruthy();
});

test("a list of 300 foods is read with one call for the names, not one per food", async () => {
  const many: Pack[] = Array.from({ length: 300 }, (_, index) => ({
    id: `01900000-0000-7000-8000-${String(index).padStart(12, "0")}`,
    product_id: index % 2 === 0 ? MILK : RICE,
    size: 1000,
    remaining: 1000,
    opened_at: null,
    frozen: false,
    date: null,
  }));
  const { api, calls } = fakeHost(many);
  show(api, "en");
  await screen.findByRole("table");
  expect(calls.filter((call) => call.path === "getFoods")).toHaveLength(1);
  expect(calls.filter((call) => call.path === "effectiveShelfLife")).toHaveLength(0);
});

/** Choose a product in the add dialog by typing part of its name. */
async function chooseProduct(search: string, name: string) {
  await userEvent.click(await screen.findByRole("button", { name: "Add package" }));
  await userEvent.type(await screen.findByRole("searchbox", { name: /^Product/ }), search);
  await userEvent.click(await screen.findByRole("button", { name: new RegExp(`^${name}`) }));
  await screen.findByRole("checkbox", { name: "This goes straight into the freezer" });
}

const submit = () => within(screen.getByRole("dialog")).getByRole("button", { name: "Add package" });
const dateBox = () => screen.getByRole("textbox", { name: /date/i });

test("D1: adding a package by hand sends its ID and the typed date read for the locale, and shows the new stock", async () => {
  const { api, calls } = fakeHost(packs());
  show(api, "en");
  await chooseProduct("milk", "Test Milk");
  await userEvent.type(await screen.findByRole("textbox", { name: /Best before date, as printed/ }), "150327");
  expect(screen.getByText("Reads as Monday, March 15, 2027.")).toBeTruthy();
  await userEvent.click(submit());
  expect(await screen.findByText("1 package of Test Milk - 1 L - (Test Dairyco) added.")).toBeTruthy();
  expect(screen.queryByRole("dialog")).toBeNull();
  const sent = calls.find((call) => call.path === "addPackages")?.input;
  // The freezer box was left alone, so the product's own default stands.
  expect(sent).toMatchObject({ product_id: MILK, date: "2027-03-15", frozen: null, added_via: "manual" });
  expect(sent).toHaveProperty("ids");
});

test("D1: a package can go straight into the freezer, which changes whether a date has to be typed", async () => {
  const { api, calls } = fakeHost(packs());
  show(api, "en");
  await chooseProduct("milk", "Test Milk");
  const box = await screen.findByRole("textbox", { name: /date/i });
  expect(box.getAttribute("aria-required")).toBe("true");
  await userEvent.click(screen.getByRole("checkbox", { name: "This goes straight into the freezer" }));
  expect(box.getAttribute("aria-required")).toBe("false");
  await userEvent.click(submit());
  await screen.findByText("1 package of Test Milk - 1 L - (Test Dairyco) added.");
  expect(calls.find((call) => call.path === "addPackages")?.input).toMatchObject({ frozen: true, date: null });
});

test("D1, B4: a loose product asks how much there is", async () => {
  const { api, calls } = fakeHost(packs());
  show(api, "en");
  await chooseProduct("loose", "Test Loose Rice");
  await userEvent.type(screen.getByRole("textbox", { name: /Amount in grams/ }), "250,5");
  await userEvent.type(dateBox(), "0327");
  await userEvent.click(submit());
  await screen.findByText("1 package of Test Loose Rice added.");
  expect(calls.find((call) => call.path === "addPackages")?.input).toMatchObject({ product_id: LOOSE, amount: 250.5, date: "2027-03-31" });
});

test("a wrong date or amount is explained before anything is sent, and categories are not offered", async () => {
  const { api, calls } = fakeHost(packs());
  show(api, "en");
  await userEvent.click(await screen.findByRole("button", { name: "Add package" }));
  expect(await screen.findByRole("button", { name: /^Test Milk/ })).toBeTruthy();
  expect(screen.queryByRole("button", { name: /^Test Dairy/ })).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: /^Test Loose Rice/ }));
  await userEvent.type(dateBox(), "9999");
  expect((await screen.findByRole("alert")).textContent).toBe("That date does not exist.");
  await userEvent.clear(dateBox());
  await userEvent.click(submit());
  expect((await screen.findByRole("alert")).textContent).toBe("Type an amount above zero, such as 250.");
  expect(calls.some((call) => call.path === "addPackages")).toBe(false);
});

test("a refusal when adding stays in the dialog as a message in the person's language", async () => {
  const { api } = fakeHost(packs(), { refuse: "date_required" });
  show(api, "nl");
  await userEvent.click(await screen.findByRole("button", { name: "Pak toevoegen" }));
  await userEvent.click(await screen.findByRole("button", { name: /^Test Milk/ }));
  await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Pak toevoegen" }));
  expect((await screen.findAllByRole("alert")).map((alert) => alert.textContent)).toContain("Typ de datum van de verpakking.");
  expect(screen.getByRole("dialog")).toBeTruthy();
});

test("C6: the date box names the format and an example, and shows how the digits were read", async () => {
  const { api } = fakeHost(packs());
  show(api, "en");
  await chooseProduct("milk", "Test Milk");
  expect(await screen.findByText(/Format DDMMYY, for example 150327/)).toBeTruthy();
  await userEvent.type(dateBox(), "150327");
  expect(screen.getByText(/Format DDMMYY, for example 150327/)).toBeTruthy();
  expect(screen.getByText("Reads as Monday, March 15, 2027.")).toBeTruthy();
});

test("C6: an invalid date is explained as it is typed and blocks the Add button until it is fixed or emptied", async () => {
  const { api, calls } = fakeHost(packs());
  show(api, "en");
  await chooseProduct("milk", "Test Milk");
  await userEvent.type(dateBox(), "320327");
  expect((await screen.findByRole("alert")).textContent).toBe("That date does not exist.");
  expect(submit().hasAttribute("disabled")).toBe(true);
  await userEvent.clear(dateBox());
  await userEvent.type(dateBox(), "150327");
  expect(submit().hasAttribute("disabled")).toBe(false);
  await userEvent.clear(dateBox());
  await userEvent.type(dateBox(), "9");
  expect(submit().hasAttribute("disabled")).toBe(true);
  // Too few digits is a quiet note, not a red alert, so it does not flash while someone is still typing.
  expect(screen.getByText("Type a day, month and year, or a month and year.")).toBeTruthy();
  expect(screen.queryByRole("alert")).toBeNull();
  await userEvent.clear(dateBox());
  expect(submit().hasAttribute("disabled")).toBe(false);
  expect(calls.some((call) => call.path === "addPackages")).toBe(false);
});

test("C6: with the household set to month-day-year the format, the example and the reading follow it", async () => {
  const { api, calls } = fakeHost(packs(), { order: "mdy" });
  show(api, "nl");
  await userEvent.click(await screen.findByRole("button", { name: "Pak toevoegen" }));
  await userEvent.click(await screen.findByRole("button", { name: /^Test Milk/ }));
  expect(await screen.findByText(/Notatie MMDDJJ, bijvoorbeeld 031527/)).toBeTruthy();
  await userEvent.type(screen.getByRole("textbox", { name: /zoals gedrukt/ }), "031527");
  expect(screen.getByText("Gelezen als maandag 15 maart 2027.")).toBeTruthy();
  await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Pak toevoegen" }));
  await screen.findByText(/toegevoegd/);
  expect(calls.find((call) => call.path === "addPackages")?.input).toMatchObject({ date: "2027-03-15" });
});

test("B19: a product is named with the pattern the person chose", async () => {
  const { api } = fakeHost(packs(), { names: "{brand} {name}, {amount}" });
  show(api, "en");
  await userEvent.click(await screen.findByRole("button", { name: "Add package" }));
  expect(await screen.findByRole("button", { name: "Test Dairyco Test Milk, 1 L" })).toBeTruthy();
});

const PERSONAL = "Test personal card";

test("the settings page keeps another module's personal cards under Personal", async () => {
  const { api } = fakeHost(packs());
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <StockApiProvider api={api}>
        <SettingsView locale="en" personal={<p>{PERSONAL}</p>} />
      </StockApiProvider>
    </QueryClientProvider>,
  );
  expect(await screen.findByRole("radio", { name: /Day, month, year/ })).toBeTruthy();
  expect(screen.getByRole("tab", { name: "Household" }).getAttribute("aria-selected")).toBe("true");
  expect(screen.getByText(PERSONAL).closest("[hidden]")).not.toBeNull();
  await userEvent.click(screen.getByRole("tab", { name: "Personal" }));
  expect(screen.getByText(PERSONAL).closest("[hidden]")).toBeNull();
  expect(screen.queryByRole("radio", { name: /Day, month, year/ })).toBeNull();
});

test("C6: the settings page shows the household's date order and saves the other one", async () => {
  const { api, calls } = fakeHost(packs());
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <StockApiProvider api={api}>
        <SettingsView locale="en" />
      </StockApiProvider>
    </QueryClientProvider>,
  );
  const dmy = await screen.findByRole("radio", { name: /Day, month, year/ });
  expect(dmy).toHaveProperty("checked", true);
  const save = within(dmy.closest("form") ?? document.body).getByRole("button", { name: "Save" });
  expect(save.hasAttribute("disabled")).toBe(true);
  await userEvent.click(screen.getByRole("radio", { name: /Month, day, year/ }));
  await userEvent.click(save);
  expect(await screen.findByText("Saved.")).toBeTruthy();
  expect(calls.find((call) => call.path === "updateHouseholdSettings")?.input).toMatchObject({ printed_date_order: "mdy", expected_updated_at: null });
  expect(await screen.findByRole("radio", { name: /Month, day, year/ })).toHaveProperty("checked", true);
});

test("D14: the settings page saves when expiring soon starts, and refuses what isn't a number of days", async () => {
  const { api, calls } = fakeHost(packs());
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <StockApiProvider api={api}>
        <SettingsView locale="en" />
      </StockApiProvider>
    </QueryClientProvider>,
  );
  const box = await screen.findByRole("textbox", { name: "Expiring soon starts" });
  expect(box).toHaveProperty("value", "7");
  const save = within(box.closest("form") ?? document.body).getByRole("button", { name: "Save" });
  await userEvent.clear(box);
  await userEvent.type(box, "400");
  expect(screen.getByText("Type a whole number of days, from 0 to 365.")).toBeTruthy();
  expect(save.hasAttribute("disabled")).toBe(true);
  await userEvent.clear(box);
  await userEvent.type(box, "1");
  expect(screen.getByText("day before")).toBeTruthy();
  await userEvent.click(save);
  expect(await screen.findByText("Saved.")).toBeTruthy();
  expect(calls.find((call) => call.path === "updateHouseholdSettings")?.input).toMatchObject({ expiring_soon_days: 1, printed_date_order: "dmy", expected_updated_at: null });
});

test("one food's stock shows alone: a product's packages with their actions, a category's products with a way back", async () => {
  const { api, calls } = fakeHost(packs(), { grouped: true });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <StockApiProvider api={api}>
        <FoodStock locale="en" foodId={CATEGORY} />
      </StockApiProvider>
    </QueryClientProvider>,
  );
  await userEvent.click(await screen.findByRole("button", { name: /Test Milk - 1 L/ }));
  expect(screen.getByRole("heading", { name: "Test Milk - 1 L - (Test Dairyco)" })).toBeTruthy();
  expect(screen.getByRole("link", { name: "Open this food" })).toBeTruthy();
  await userEvent.click(screen.getAllByRole("button", { name: "Open a package of Test Milk" })[0] ?? document.body);
  await waitFor(() => { expect(calls.map((call) => call.path)).toContain("openPackage"); });
  await userEvent.click(screen.getByRole("button", { name: "Test Dairy" }));
  // The category itself is what the panel is on, so it gets no link.
  expect(screen.queryByRole("link", { name: "Open this category" })).toBeNull();
});

test("H2: Home's lines say what is past its date or close to it, worst first, and how much is open", async () => {
  const item = (id: string, product: string, status: string, days: number, date: string, changes: object = {}) => ({ package: { id, product_id: product, remaining: 750, opened_at: null, date, date_origin: "printed", ...changes }, status, date_type: "use_by", days_left: days });
  const link: ClientLink<ClientContext> = {
    call: (path) => {
      switch (path.join(".")) {
        case "expiryList":
          return Promise.resolve({
            today: "2026-12-22",
            items: [
              item("a", MILK, "expired", -2, "2026-12-20"),
              item("b", LOOSE, "expiring_soon", 1, "2026-12-23", { date_origin: "default" }),
              item("c", MILK, "expiring_soon", 5, "2026-12-27", { opened_at: "2026-12-21T10:00:00.000Z" }),
            ],
          });
        case "getFoods":
          return Promise.resolve([MILK, LOOSE].map((id) => ({ kind: "product", food: { id, name: id === MILK ? "Test Milk" : "Test Rice", measure: "ml" }, product: { brand: null, package_size: null } })));
        case "personSettings":
          return Promise.resolve({ product_name_format: "{name}", updated_at: null });
        default:
          return Promise.resolve([]);
      }
    },
  };
  const api: StockApi = { stock: createTanstackQueryUtils(createORPCClient<ContractRouterClient<typeof stockContract>>(link)), catalog: createTanstackQueryUtils(createORPCClient<ContractRouterClient<typeof catalogContract>>(link)), scanner: idleScanner };
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <StockApiProvider api={api}>
        <ul>
          <ExpiryLines locale="en" />
        </ul>
      </StockApiProvider>
    </QueryClientProvider>,
  );
  expect(await screen.findByText("Use by Dec 20, 2 days ago")).toBeTruthy();
  expect(screen.getAllByRole("listitem").map((line) => line.textContent)).toEqual([
    "Test MilkUse by Dec 20, 2 days agoExpired",
    "Test RiceUse by tomorrow, estimatedExpiring soon",
    "Test Milk750 mL open, use by Dec 27Expiring soon",
  ]);
  // Milk has an expired package too, so its expiring line opens the filter that lists it.
  expect(screen.getAllByRole("link").map((line) => line.getAttribute("href"))).toEqual(["/stock?filter=expired", "/stock?filter=expiring_soon", "/stock?filter=expired"]);
});
