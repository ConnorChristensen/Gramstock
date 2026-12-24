// The scan screen (D1, D2, D5, D8, D9, J9): the camera can't run in these tests, so a typed barcode takes the path a scanned one does, and
// the screen is expected to say why the camera is off. The reader's .wasm file is checked to come from the app itself.
import { formatAmount } from "@gramstock/shared/format-amount";
import { expect, test } from "@playwright/test";
import { catalogMessages, dateIn, seedBarcode, seedPackage, seedProduct, stockMessages, uniqueBarcode, uniqueName, rowDetails } from "./support.ts";

type Language = "en" | "nl" | "en-XA" | "en-XB";

function languageOf(locale: string | undefined): Language {
  return locale === "nl" || locale === "en-XA" || locale === "en-XB" ? locale : "en";
}

// The mode is the host's, shared by every screen (D17), and these tests run side by side on one host: each test gets a mode of its own.
test.beforeEach(async ({ context }) => {
  let mode = "in";
  await context.route("**/api/scanner**", async (route) => {
    const request = route.request();
    if (request.method() === "PUT") {
      mode = (request.postData() ?? "").replaceAll(/.*"mode":"(\w+)".*/gu, "$1");
    }
    await route.fulfill({ json: { mode, waiting: [], results: [] } });
  });
});

test("scans in a known barcode with the printed date, then the next one, without leaving the screen", async ({ page, locale }) => {
  const t = stockMessages(languageOf(locale));
  const first = uniqueName("Milk");
  const second = uniqueName("Rice");
  const firstCode = uniqueBarcode();
  const secondCode = uniqueBarcode();
  await seedBarcode(await seedProduct(first), firstCode);
  await seedBarcode(await seedProduct(second, "g"), secondCode, 2);

  await page.goto("/scan");
  // Localhost counts as secure, but the test browser has no camera: either way the screen says so and keeps the typed way open.
  await expect(page.locator("[data-camera-problem]")).toBeVisible();
  const typed = page.getByLabel(t("scan_typed_label"));

  await typed.fill(firstCode);
  await page.getByRole("button", { name: t("scan_typed_submit") }).click();
  await page.getByLabel(new RegExp(`^${t("add_date_label")}`)).fill("010133");
  await page.getByRole("button", { name: t("scan_entry_add"), exact: true }).click();
  await expect(page.getByRole("listitem").filter({ hasText: first })).toHaveCount(1);

  await typed.fill(secondCode);
  await page.getByRole("button", { name: t("scan_typed_submit") }).click();
  await expect(page.getByText(t("scan_entry_packages", { count: 2 }))).toBeVisible();
  await page.getByLabel(new RegExp(`^${t("add_date_label")}`)).fill("010133");
  await page.getByRole("button", { name: t("scan_entry_add"), exact: true }).click();
  await expect(page.getByRole("listitem").filter({ hasText: second })).toHaveCount(2);

  await page.goto("/stock");
  await page.getByRole("searchbox", { name: t("search_label") }).fill(first);
  await expect(page.getByRole("button", { name: rowDetails(t, first) })).toBeVisible();
});

test("opens a package and scans one out as binned by barcode", async ({ page, locale }) => {
  const t = stockMessages(languageOf(locale));
  const name = uniqueName("Yoghurt");
  const code = uniqueBarcode();
  const food = await seedProduct(name);
  await seedBarcode(food, code);
  await seedPackage(food, dateIn(30));
  // Something stays in stock whichever tests run beside this one: an empty stock has no search box.
  await seedPackage(await seedProduct(uniqueName("Butter")), dateIn(30));

  await page.goto("/scan");
  await page.getByRole("button", { name: t("scan_mode_open") }).click();
  await page.getByLabel(t("scan_typed_label")).fill(code);
  await page.getByRole("button", { name: t("scan_typed_submit") }).click();
  // The default pattern shows the package size after the name (B19).
  await expect(page.getByText(t("scan_opened", { name: `${name} - ${formatAmount(1000, "ml", languageOf(locale))}` }))).toBeVisible();

  await page.getByRole("button", { name: t("scan_mode_bin") }).click();
  await page.getByLabel(t("scan_typed_label")).fill(code);
  await page.getByRole("button", { name: t("scan_typed_submit") }).click();
  // The line about binning, not the one about opening: leaving the page before it would cancel the scan.
  const litre = formatAmount(1000, "ml", languageOf(locale));
  await expect(page.getByText(t("scan_binned_out", { name: `${name} - ${litre}`, amount: litre }))).toBeVisible();

  // The only package is gone: the food no longer shows in the stock.
  await page.goto("/stock");
  await page.getByRole("searchbox", { name: t("search_label") }).fill(name);
  await expect(page.getByRole("button", { name: rowDetails(t, name) })).toHaveCount(0);
});

test("an unknown barcode leads to the food form with the barcode already in it", async ({ page, locale }) => {
  const t = stockMessages(languageOf(locale));
  const c = catalogMessages(languageOf(locale));
  const code = uniqueBarcode();

  await page.goto("/scan");
  await page.getByLabel(t("scan_typed_label")).fill(code);
  await page.getByRole("button", { name: t("scan_typed_submit") }).click();
  await page.getByRole("listitem").filter({ hasText: code }).getByRole("button", { name: t("scan_unknown_add") }).click();
  await page.getByRole("link", { name: t("barcode_create") }).click();
  await expect(page).toHaveURL(new RegExp(`/foods/new\\?barcode=${code}&back=scan`));
  await expect(page.getByLabel(c("barcode_label", { number: 1 }), { exact: true })).toHaveValue(code);
});

test("an unknown barcode that Open Food Facts knows opens the food form filled in, to be confirmed and saved (D3)", async ({ page, locale }) => {
  const t = stockMessages(languageOf(locale));
  const c = catalogMessages(languageOf(locale));
  // The stand-in (e2e/stub) knows barcodes that start with 99999 as "Test Cola", 330 ml, by Testco.
  const code = `99999${uniqueBarcode().slice(5)}`;

  await page.goto("/scan");
  await page.getByLabel(t("scan_typed_label")).fill(code);
  await page.getByRole("button", { name: t("scan_typed_submit") }).click();
  await page.getByRole("listitem").filter({ hasText: code }).getByRole("button", { name: t("scan_unknown_add") }).click();
  await page.getByRole("link", { name: t("barcode_create") }).click();
  await expect(page.getByText(c("lookup_found"))).toBeVisible();
  await expect(page.getByLabel(new RegExp(`^${c("name_label")}`))).toHaveValue("Test Cola");
  await expect(page.getByLabel(new RegExp(`^${c("brand_label")}`))).toHaveValue("Testco");
  await expect(page.getByLabel(c("barcode_label", { number: 1 }), { exact: true })).toHaveValue(code);

  // Confirmed, with a name of its own (tests share one database, and the filled-in name is the same in every run).
  // Random all through, so the check for look-alike names (B15) doesn't take it for the same food saved by another project's run.
  const name = Math.random().toString(36).slice(2, 12);
  await page.getByLabel(new RegExp(`^${c("name_label")}`)).fill(name);
  await page.getByRole("button", { name: c("save_create") }).click();
  // Back on the scan screen with the new product's date entry open (D3).
  await expect(page).toHaveURL(/\/scan$/);
  await expect(page.getByText(name)).toBeVisible();
  await expect(page.getByLabel(new RegExp(`^${t("add_date_label")}`))).toBeVisible();
});

test("an unknown barcode that Open Food Facts doesn't know opens an empty form and says so (D3)", async ({ page, locale }) => {
  const t = stockMessages(languageOf(locale));
  const c = catalogMessages(languageOf(locale));
  const code = uniqueBarcode();
  await page.goto("/scan");
  await page.getByLabel(t("scan_typed_label")).fill(code);
  await page.getByRole("button", { name: t("scan_typed_submit") }).click();
  await page.getByRole("listitem").filter({ hasText: code }).getByRole("button", { name: t("scan_unknown_add") }).click();
  await page.getByRole("link", { name: t("barcode_create") }).click();
  await expect(page.getByText(c("lookup_not_found"))).toBeVisible();
  await expect(page.getByLabel(c("barcode_label", { number: 1 }), { exact: true })).toHaveValue(code);
});

test("an unknown barcode can be given to a product that already exists, which the next scan then adds (D3)", async ({ page, locale }) => {
  const t = stockMessages(languageOf(locale));
  const name = uniqueName("Oats");
  const code = uniqueBarcode();
  await seedProduct(name, "g");

  await page.goto("/scan");
  await page.getByLabel(t("scan_typed_label")).fill(code);
  await page.getByRole("button", { name: t("scan_typed_submit") }).click();
  await page.getByRole("listitem").filter({ hasText: code }).getByRole("button", { name: t("scan_unknown_add") }).click();
  await page.getByRole("combobox", { name: t("add_product_label") }).fill(name);
  await page.getByRole("option", { name: new RegExp(name) }).click();
  await page.getByRole("button", { name: t("barcode_attach") }).click();
  await page.getByRole("button", { name: t("barcode_done") }).click();

  await page.getByLabel(t("scan_typed_label")).fill(code);
  await page.getByRole("button", { name: t("scan_typed_submit") }).click();
  await expect(page.getByLabel(new RegExp(`^${t("add_date_label")}`))).toBeVisible();
});

test("what was scanned in shows on another screen by itself, and can be undone (D16)", async ({ page, context, locale }) => {
  const t = stockMessages(languageOf(locale));
  const name = uniqueName("Beans");
  const code = uniqueBarcode();
  const unknown = uniqueBarcode();
  await seedBarcode(await seedProduct(name), code);

  await page.goto("/scan");
  await expect(page.getByRole("heading", { name: t("recent_title") })).toBeVisible();

  const phone = await context.newPage();
  await phone.goto("/scan");
  await phone.getByLabel(t("scan_typed_label")).fill(code);
  await phone.getByRole("button", { name: t("scan_typed_submit") }).click();
  await phone.getByLabel(new RegExp(`^${t("add_date_label")}`)).fill("010133");
  await phone.getByRole("button", { name: t("scan_entry_add"), exact: true }).click();
  await phone.getByLabel(t("scan_typed_label")).fill(unknown);
  await phone.getByRole("button", { name: t("scan_typed_submit") }).click();

  const line = page.getByRole("listitem").filter({ hasText: name });
  await expect(line).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: unknown })).toContainText(t("recent_not_in_stock"));

  await line.getByRole("button", { name: t("recent_undo") }).click();
  await expect(line).toHaveCount(0);
  await page.goto("/stock");
  await page.getByRole("searchbox", { name: t("search_label") }).fill(name);
  await expect(page.getByRole("button", { name: rowDetails(t, name) })).toHaveCount(0);
});

test("the barcode reader's .wasm file is served by the app itself", async ({ request }) => {
  const response = await request.get("/zxing-wasm/reader.wasm");
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toBe("application/wasm");
  const bytes = await response.body();
  expect([...bytes.subarray(0, 4)]).toEqual([0x00, 0x61, 0x73, 0x6d]);
});
