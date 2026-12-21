// The stock view in a DOM, against a small in-memory stand-in for the APIs: what it shows, and what its buttons send.
import { createORPCClient, ORPCError, type ClientContext, type ClientLink } from "@orpc/client";
import type { ContractRouterClient } from "@orpc/contract";
import { createTanstackQueryUtils } from "@orpc/tanstack-query";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { catalogContract } from "@gramstock/catalog-contract/routes";
import { stockContract } from "@gramstock/stock-contract/routes";
import { StockApiProvider, type StockApi } from "../src/api.tsx";
import type { Locale } from "../src/messages.ts";
import { SettingsView } from "../src/settings-view.tsx";
import { StockView } from "../src/stock-view.tsx";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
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
function fakeHost(packs: Pack[], options: { refuse?: string; statuses?: Record<string, string>; order?: "dmy" | "mdy" } = {}) {
  const settings: { caution: string; reminder_time: null; printed_date_order: "dmy" | "mdy"; updated_at: string | null } = { caution: "typical", reminder_time: null, printed_date_order: options.order ?? "dmy", updated_at: null };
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
            ids.map((id) => ({ kind: "product", food: { id, name: id === MILK ? "Test Milk 1 L" : "Test Rice", measure: id === MILK ? "ml" : "g" }, product: {} })),
          );
        }
        case "householdSettings":
          return Promise.resolve({ ...settings });
        case "updateHouseholdSettings": {
          const body = typeof input === "object" && input !== null ? input : {};
          if ("printed_date_order" in body && (body.printed_date_order === "dmy" || body.printed_date_order === "mdy")) {
            settings.printed_date_order = body.printed_date_order;
            settings.updated_at = "2026-12-21T10:00:00.000Z";
          }
          return Promise.resolve({ ...settings });
        }
        case "listFoods":
          return Promise.resolve([
            { kind: "product", food: { id: MILK, name: "Test Milk 1 L", measure: "ml" }, product: { package_size: 1000, loose: false } },
            { kind: "product", food: { id: LOOSE, name: "Test Loose Rice", measure: "g" }, product: { package_size: null, loose: true } },
            { kind: "category", food: { id: CATEGORY, name: "Test Dairy", measure: "ml" } },
          ]);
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
          return Promise.resolve({ date_type: { kind: "own", value: "best_before" } });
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

const MILK_FRESH = "01900000-0000-7000-8000-0000000000a1";
const MILK_FROZEN = "01900000-0000-7000-8000-0000000000a2";
const RICE_PACK = "01900000-0000-7000-8000-0000000000a3";

const packs = (): Pack[] => [
  { id: MILK_FRESH, product_id: MILK, size: 1000, remaining: 1000, opened_at: null, frozen: false, date: "2027-01-15" },
  { id: MILK_FROZEN, product_id: MILK, size: 1000, remaining: 1000, opened_at: null, frozen: true, date: "2027-03-21" },
  { id: RICE_PACK, product_id: RICE, size: 500, remaining: 500, opened_at: null, frozen: false, date: null },
];

/** The section with this heading, so a food that is in both sections is read in the right one. */
function sectionOf(heading: string) {
  return within(screen.getByRole("heading", { name: new RegExp(heading) }).closest("section") ?? document.body);
}

test("shows a row per food in each section, with its amount and next date, and no package buttons until a food is chosen", async () => {
  const { api } = fakeHost(packs());
  show(api, "en");
  expect(await screen.findByRole("heading", { name: /In the cupboard and fridge/ })).toBeTruthy();
  const freezer = sectionOf("In the freezer");
  expect(freezer.getByText("Test Milk 1 L")).toBeTruthy();
  expect(freezer.getByText("1 L")).toBeTruthy();
  expect(freezer.getByText("Mar 21, 2027")).toBeTruthy();
  const fresh = sectionOf("In the cupboard and fridge");
  expect(fresh.getByText("Jan 15, 2027")).toBeTruthy();
  expect(fresh.getByText("No date")).toBeTruthy();
  expect(screen.queryByRole("button", { name: /Open a package/ })).toBeNull();
});

test("shows the same in Dutch, with Dutch formats", async () => {
  const { api } = fakeHost(packs());
  show(api, "nl");
  expect(await screen.findByRole("heading", { name: /In de vriezer/ })).toBeTruthy();
  expect(sectionOf("In de vriezer").getByText("1 l")).toBeTruthy();
  expect(sectionOf("In de vriezer").getByText("21 mrt 2027")).toBeTruthy();
});

/** Makes the screen count as wide (a desktop) or not (a phone), whatever size the test browser's window is. */
function screenWidth(wide: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: wide, media: query, addEventListener: () => undefined, removeEventListener: () => undefined }));
}

test("choosing a food shows its packages in a modal on a small screen, with what the date means and their actions", async () => {
  screenWidth(false);
  const { api } = fakeHost(packs());
  show(api, "en");
  await screen.findByRole("heading", { name: /In the freezer/ });
  await userEvent.click(sectionOf("In the freezer").getByRole("button", { name: "Show details of Test Milk 1 L" }));
  expect(await screen.findByText("Best before Mar 21, 2027")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Thaw a package of Test Milk 1 L" })).toBeTruthy();
  expect(screen.getByRole("dialog", { name: "Test Milk 1 L" })).toBeTruthy();
  await userEvent.click(screen.getByRole("button", { name: "Close details" }));
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("on a wide screen the details sit in a panel beside the list, and the list stays", async () => {
  screenWidth(true);
  const { api } = fakeHost(packs());
  show(api, "en");
  await screen.findByRole("heading", { name: /In the freezer/ });
  await userEvent.click(sectionOf("In the freezer").getByRole("button", { name: "Show details of Test Milk 1 L" }));
  const panel = await screen.findByRole("complementary", { name: "Test Milk 1 L" });
  expect(within(panel).getByRole("button", { name: "Thaw a package of Test Milk 1 L" })).toBeTruthy();
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.getByText("Test Rice")).toBeTruthy();
});

test("opening a package sends the action with a movement ID and the row then shows it as open", async () => {
  const { api, calls } = fakeHost(packs());
  show(api, "en");
  await userEvent.click(await screen.findByRole("button", { name: "Show details of Test Rice" }));
  await userEvent.click(await screen.findByRole("button", { name: "Open a package of Test Rice" }));
  expect((await screen.findAllByText("1 open")).length).toBeGreaterThan(0);
  const sent = calls.find((call) => call.path === "openPackage")?.input;
  expect(sent).toMatchObject({ package_id: RICE_PACK });
  expect(sent).toHaveProperty("movement_id");
});

test("a refusal is shown as a message in the person's language, not as its code", async () => {
  const { api } = fakeHost(packs(), { refuse: "package_already_open" });
  show(api, "nl");
  await userEvent.click(await screen.findByRole("button", { name: "Details van Test Rice tonen" }));
  await userEvent.click(await screen.findByRole("button", { name: "Een pak Test Rice openen" }));
  expect((await screen.findByRole("alert")).textContent).toBe("Dat pak is al open.");
});

test("the search box narrows the list ignoring case and accents, and says so when nothing matches", async () => {
  const { api } = fakeHost(packs());
  show(api, "en");
  await screen.findByRole("heading", { name: /In the freezer/ });
  await userEvent.type(screen.getByRole("searchbox", { name: "Search foods" }), "RICE");
  expect(screen.getByText("Test Rice")).toBeTruthy();
  expect(screen.queryByText("Test Milk 1 L")).toBeNull();
  await userEvent.clear(screen.getByRole("searchbox", { name: "Search foods" }));
  await userEvent.type(screen.getByRole("searchbox", { name: "Search foods" }), "zzz");
  expect(await screen.findByText("No foods match")).toBeTruthy();
  await userEvent.click(screen.getByRole("button", { name: "Clear search and filter" }));
  expect(await screen.findByText("Test Rice")).toBeTruthy();
});

test("a status filter keeps only the foods in that state and shows how many there are", async () => {
  const { api } = fakeHost(packs(), { statuses: { [MILK_FRESH]: "expired" } });
  show(api, "en");
  const filter = await screen.findByRole("button", { name: /^Expired/ });
  expect(filter.textContent).toBe("Expired1");
  await userEvent.click(filter);
  expect(screen.getByText("Test Milk 1 L")).toBeTruthy();
  expect(screen.queryByText("Test Rice")).toBeNull();
});

test("with no packages it explains what to do instead of showing a blank page", async () => {
  const { api } = fakeHost([]);
  show(api, "en");
  expect(await screen.findByText("Nothing in stock yet")).toBeTruthy();
  expect(screen.getByText("Add a food and its first package, and it will show up here.")).toBeTruthy();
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
  await screen.findByRole("heading", { name: /In the cupboard and fridge/ });
  expect(calls.filter((call) => call.path === "getFoods")).toHaveLength(1);
  expect(calls.filter((call) => call.path === "effectiveShelfLife")).toHaveLength(0);
});

/** Choose a product in the add dialog by typing part of its name. */
async function chooseProduct(search: string, name: string) {
  await userEvent.click(await screen.findByRole("button", { name: "Add packages" }));
  await userEvent.type(await screen.findByRole("searchbox", { name: "Find a product" }), search);
  await userEvent.click(await screen.findByRole("button", { name: new RegExp(name) }));
}

test("D1: adding packages by hand sends one ID per package, the typed date read for the locale, and shows the new stock", async () => {
  const { api, calls } = fakeHost(packs());
  show(api, "en");
  await chooseProduct("milk", "Test Milk 1 L");
  const count = screen.getByRole("textbox", { name: /Number of packages/ });
  await userEvent.clear(count);
  await userEvent.type(count, "3");
  await userEvent.type(screen.getByRole("textbox", { name: /Date on the package/ }), "150327");
  expect(screen.getByText(/Read as Mar 15, 2027\./)).toBeTruthy();
  await userEvent.click(screen.getByRole("button", { name: "Add" }));
  expect(await screen.findByText("3 packages of Test Milk 1 L added.")).toBeTruthy();
  expect(screen.queryByRole("dialog")).toBeNull();
  const sent = calls.find((call) => call.path === "addPackages")?.input;
  expect(sent).toMatchObject({ product_id: MILK, date: "2027-03-15", added_via: "manual" });
  expect(sent).toHaveProperty("ids");
  expect(new Set(typeof sent === "object" && sent !== null && "ids" in sent && Array.isArray(sent.ids) ? sent.ids : []).size).toBe(3);
});

test("D1, B4: a loose product asks how much there is and adds one package of that amount", async () => {
  const { api, calls } = fakeHost(packs());
  show(api, "en");
  await chooseProduct("loose", "Test Loose Rice");
  expect(screen.queryByRole("textbox", { name: /Number of packages/ })).toBeNull();
  await userEvent.type(screen.getByRole("textbox", { name: /Amount in grams/ }), "250,5");
  await userEvent.type(screen.getByRole("textbox", { name: /Date on the package/ }), "0327");
  await userEvent.click(screen.getByRole("button", { name: "Add" }));
  await screen.findByText("1 package of Test Loose Rice added.");
  expect(calls.find((call) => call.path === "addPackages")?.input).toMatchObject({ product_id: LOOSE, amount: 250.5, date: "2027-03-31" });
});

test("a wrong date or amount is explained before anything is sent, and categories are not offered", async () => {
  const { api, calls } = fakeHost(packs());
  show(api, "en");
  await userEvent.click(await screen.findByRole("button", { name: "Add packages" }));
  expect(await screen.findByRole("button", { name: /Test Milk 1 L/ })).toBeTruthy();
  expect(screen.queryByText("Test Dairy")).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: /Test Loose Rice/ }));
  const box = screen.getByRole("textbox", { name: /Date on the package/ });
  await userEvent.type(box, "9999");
  expect((await screen.findByRole("alert")).textContent).toBe("That date does not exist.");
  await userEvent.clear(box);
  await userEvent.click(screen.getByRole("button", { name: "Add" }));
  expect((await screen.findByRole("alert")).textContent).toBe("Type an amount above zero, such as 250.");
  expect(calls.some((call) => call.path === "addPackages")).toBe(false);
});

test("a refusal when adding stays in the dialog as a message in the person's language", async () => {
  const { api } = fakeHost(packs(), { refuse: "date_required" });
  show(api, "nl");
  await userEvent.click(await screen.findByRole("button", { name: "Pakken toevoegen" }));
  await userEvent.click(await screen.findByRole("button", { name: /Test Milk 1 L/ }));
  await userEvent.click(screen.getByRole("button", { name: "Toevoegen" }));
  expect((await screen.findAllByRole("alert")).map((alert) => alert.textContent)).toContain("Typ de datum van de verpakking.");
  expect(screen.getByRole("dialog")).toBeTruthy();
});

test("C6: the date box names the format and an example, and shows how the digits were read", async () => {
  const { api } = fakeHost(packs());
  show(api, "en");
  await chooseProduct("milk", "Test Milk 1 L");
  expect(await screen.findByText(/Format DDMMYY, for example 150327/)).toBeTruthy();
  await userEvent.type(screen.getByRole("textbox", { name: /Date on the package/ }), "150327");
  expect(screen.getByText(/Format DDMMYY, for example 150327/)).toBeTruthy();
  expect(screen.getByText("Read as Mar 15, 2027.")).toBeTruthy();
});

test("C6: an invalid date is explained as it is typed and blocks the Add button until it is fixed or emptied", async () => {
  const { api, calls } = fakeHost(packs());
  show(api, "en");
  await chooseProduct("milk", "Test Milk 1 L");
  const add = screen.getByRole("button", { name: "Add" });
  const box = screen.getByRole("textbox", { name: /Date on the package/ });
  await userEvent.type(box, "320327");
  expect((await screen.findByRole("alert")).textContent).toBe("That date does not exist.");
  expect(add.hasAttribute("disabled")).toBe(true);
  await userEvent.clear(box);
  await userEvent.type(box, "150327");
  expect(add.hasAttribute("disabled")).toBe(false);
  await userEvent.clear(box);
  await userEvent.type(box, "9");
  expect(add.hasAttribute("disabled")).toBe(true);
  // Too few digits is a quiet note, not a red alert, so it does not flash while someone is still typing.
  expect(screen.getByText("Type a day, month and year, or a month and year.")).toBeTruthy();
  expect(screen.queryByRole("alert")).toBeNull();
  await userEvent.clear(box);
  expect(add.hasAttribute("disabled")).toBe(false);
  expect(calls.some((call) => call.path === "addPackages")).toBe(false);
});

test("C6: with the household set to month-day-year the format, the example and the reading follow it", async () => {
  const { api, calls } = fakeHost(packs(), { order: "mdy" });
  show(api, "nl");
  await userEvent.click(await screen.findByRole("button", { name: "Pakken toevoegen" }));
  await userEvent.click(await screen.findByRole("button", { name: /Test Milk 1 L/ }));
  expect(await screen.findByText(/Notatie MMDDJJ, bijvoorbeeld 031527/)).toBeTruthy();
  await userEvent.type(screen.getByRole("textbox", { name: /Datum op het pak/ }), "031527");
  expect(screen.getByText("Gelezen als 15 mrt 2027.")).toBeTruthy();
  await userEvent.click(screen.getByRole("button", { name: "Toevoegen" }));
  await screen.findByText(/toegevoegd/);
  expect(calls.find((call) => call.path === "addPackages")?.input).toMatchObject({ date: "2027-03-15" });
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
  const save = screen.getByRole("button", { name: "Save" });
  expect(save.hasAttribute("disabled")).toBe(true);
  await userEvent.click(screen.getByRole("radio", { name: /Month, day, year/ }));
  await userEvent.click(save);
  expect(await screen.findByText("Saved.")).toBeTruthy();
  expect(calls.find((call) => call.path === "updateHouseholdSettings")?.input).toMatchObject({ printed_date_order: "mdy", caution: "typical", expected_updated_at: null });
  expect(await screen.findByRole("radio", { name: /Month, day, year/ })).toHaveProperty("checked", true);
});
