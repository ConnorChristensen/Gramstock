// The scan screen (D1, D2, D5, D8, D9, J9): the camera can't run in these tests, so a typed barcode takes the path a scanned one does, and
// the screen is expected to say why the camera is off. The reader's .wasm file is checked to come from the app itself.
import { expect, test } from "@playwright/test";
import { catalogMessages, dateIn, seedBarcode, seedPackage, seedProduct, stockMessages, uniqueBarcode, uniqueName } from "./support.ts";

type Language = "en" | "nl" | "en-XA" | "en-XB";

function languageOf(locale: string | undefined): Language {
  return locale === "nl" || locale === "en-XA" || locale === "en-XB" ? locale : "en";
}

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
  await expect(page.getByText(t("scan_added", { count: 1, name: first }))).toBeVisible();

  await typed.fill(secondCode);
  await page.getByRole("button", { name: t("scan_typed_submit") }).click();
  await expect(page.getByText(t("scan_entry_packages", { count: 2 }))).toBeVisible();
  await page.getByLabel(new RegExp(`^${t("add_date_label")}`)).fill("010133");
  await page.getByRole("button", { name: t("scan_entry_add"), exact: true }).click();
  await expect(page.getByText(t("scan_added", { count: 2, name: second }))).toBeVisible();

  await page.goto("/stock");
  await page.getByRole("searchbox", { name: t("search_label") }).fill(first);
  await expect(page.getByRole("button", { name: t("row_details", { name: first }) })).toBeVisible();
});

test("opens a package and scans one out as binned by barcode", async ({ page, locale }) => {
  const t = stockMessages(languageOf(locale));
  const name = uniqueName("Yoghurt");
  const code = uniqueBarcode();
  const food = await seedProduct(name);
  await seedBarcode(food, code);
  await seedPackage(food, dateIn(30));

  await page.goto("/scan");
  await page.getByRole("button", { name: t("scan_mode_open") }).click();
  await page.getByLabel(t("scan_typed_label")).fill(code);
  await page.getByRole("button", { name: t("scan_typed_submit") }).click();
  await expect(page.getByText(t("scan_opened", { name }))).toBeVisible();

  await page.getByRole("button", { name: t("scan_mode_out") }).click();
  await page.getByLabel(t("scan_binned")).check();
  await page.getByLabel(t("scan_typed_label")).fill(code);
  await page.getByRole("button", { name: t("scan_typed_submit") }).click();
  await expect(page.getByRole("list").getByText(new RegExp(name)).first()).toBeVisible();

  // The only package is gone: the food no longer shows in the stock.
  await page.goto("/stock");
  await page.getByRole("searchbox", { name: t("search_label") }).fill(name);
  await expect(page.getByRole("button", { name: t("row_details", { name }) })).toHaveCount(0);
});

test("an unknown barcode leads to the food form with the barcode already in it", async ({ page, locale }) => {
  const t = stockMessages(languageOf(locale));
  const c = catalogMessages(languageOf(locale));
  const code = uniqueBarcode();

  await page.goto("/scan");
  await page.getByLabel(t("scan_typed_label")).fill(code);
  await page.getByRole("button", { name: t("scan_typed_submit") }).click();
  await page.getByRole("link", { name: t("scan_unknown_add") }).click();
  await expect(page).toHaveURL(new RegExp(`/foods/new\\?barcode=${code}`));
  await expect(page.getByLabel(c("barcode_label", { number: 1 }), { exact: true })).toHaveValue(code);
});

test("the barcode reader's .wasm file is served by the app itself", async ({ request }) => {
  const response = await request.get("/zxing-wasm/reader.wasm");
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toBe("application/wasm");
  const bytes = await response.body();
  expect([...bytes.subarray(0, 4)]).toEqual([0x00, 0x61, 0x73, 0x6d]);
});
