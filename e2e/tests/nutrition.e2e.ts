// Turning nutrition on, typing a food's values from the pack, and turning it off again (A4, B3, L5). On a host of its
// own, one project after another (see `playwright.config.ts`): there is one person, and the switch changes every screen.
// For the same reason the tests of this file run in order.
import type { ContractRouterClient } from "@orpc/contract";
import { createORPCClient } from "@orpc/client";
import { OpenAPILink } from "@orpc/openapi-client/fetch";
import { expect, test } from "@playwright/test";
import { catalogContract } from "@gramstock/catalog-contract/routes";
import { nutritionContract } from "@gramstock/nutrition-contract/routes";
import { nutritionMessages } from "@gramstock/nutrition-ui/messages";
import { FoodId, newId } from "@gramstock/shared/ids";
import { NUTRITION_HOST_URL } from "../playwright.config.ts";
import { catalogMessages, stockMessages, uniqueBarcode, uniqueName } from "./support.ts";

type Language = "en" | "nl" | "en-XA" | "en-XB";

function languageOf(locale: string | undefined): Language {
  return locale === "nl" || locale === "en-XA" || locale === "en-XB" ? locale : "en";
}

const catalog: ContractRouterClient<typeof catalogContract> = createORPCClient(new OpenAPILink(catalogContract, { url: `${NUTRITION_HOST_URL}/catalog` }));
const nutrition: ContractRouterClient<typeof nutritionContract> = createORPCClient(new OpenAPILink(nutritionContract, { url: `${NUTRITION_HOST_URL}/nutrition` }));

test.describe.configure({ mode: "serial" });

async function setTrackingThroughTheApi(tracking: boolean): Promise<void> {
  const { updated_at } = await nutrition.getSettings();
  await nutrition.updateSettings({ tracking, expected_updated_at: updated_at });
}

test("turns nutrition on, keeps what is typed from the pack, and shows none of it once off", async ({ page, locale }) => {
  const language = languageOf(locale);
  const t = catalogMessages(language);
  const nt = nutritionMessages(language);
  const food = newId(FoodId);
  await catalog.createFood({ kind: "product", id: food, name: uniqueName("Oats"), measure: "g", package_size: 500 });
  await setTrackingThroughTheApi(false);

  const section = page.getByText(t("nutrition_legend", { unit: "g" }));
  const box = (name: string) => page.getByRole("textbox", { name });
  const decimal = language === "nl" ? "13,5" : "13.5";
  const openSettings = async () => {
    await page.goto("/settings");
    await page.getByRole("tab", { name: stockMessages(language)("settings_tab_personal") }).click();
  };
  const card = page.getByRole("form", { name: nt("nutrition_title") });
  const setTracking = async (on: boolean) => {
    await openSettings();
    await card.getByRole("switch").setChecked(on);
    await card.getByRole("button", { name: nt("save") }).click();
    await expect(card.getByText(nt("saved"))).toBeVisible();
  };

  await page.goto(`/foods/${food}`);
  await expect(page.getByRole("button", { name: t("save_edit") })).toBeVisible();
  await expect(section).toHaveCount(0);

  await setTracking(true);
  await expect(page.getByRole("form", { name: nt("energy_title") })).toBeVisible();

  await page.goto(`/foods/${food}`);
  await section.click();
  await box(t("nutrient_energy_kcal")).fill("370");
  await box(t("nutrient_protein")).fill(decimal);
  await box(t("nutrient_salt")).fill("0");
  await page.getByRole("button", { name: t("save_edit") }).click();
  await expect(page.getByRole("button", { name: t("saved_button") })).toBeVisible();

  await page.reload();
  await section.click();
  await expect(box(t("nutrient_energy_kcal"))).toHaveValue("370");
  await expect(box(t("nutrient_protein"))).toHaveValue(decimal);
  await expect(box(t("nutrient_salt"))).toHaveValue("0");
  await expect(box(t("nutrient_sugars"))).toHaveValue("");

  await setTracking(false);
  await expect(page.getByRole("form", { name: nt("energy_title") })).toHaveCount(0);
  await page.goto(`/foods/${food}`);
  await expect(page.getByRole("button", { name: t("save_edit") })).toBeVisible();
  await expect(section).toHaveCount(0);
});

test("fills a scanned product's values from its label, and lists it as lacking the one the label hasn't (B3, B11)", async ({ page, locale }) => {
  const t = catalogMessages(languageOf(locale));
  await setTrackingThroughTheApi(true);
  // The stand-in (e2e/stub) knows barcodes that start with 99999 as "Test Cola".
  const code = `99999${uniqueBarcode().slice(5)}`;
  const box = (name: string) => page.getByRole("textbox", { name });

  await page.goto(`/foods/new?barcode=${code}`);
  await expect(page.getByText(t("lookup_found"), { exact: true })).toBeVisible();
  await expect(box(t("nutrient_energy_kcal"))).toHaveValue("42");
  await expect(box(t("nutrient_protein"))).toHaveValue("");
  await expect(box(t("nutrient_carbohydrate"))).toHaveValue("");
  const check = t("nutrition_carbohydrate_check", { amount: new Intl.NumberFormat(locale, { style: "unit", unit: "gram" }).format(10.6) });
  await expect(page.getByText(check)).toBeVisible();
  await box(t("nutrient_carbohydrate")).fill("10");
  await expect(page.getByText(check)).toHaveCount(0);
  // Random all through, so the check for look-alike names (B15) doesn't take it for another project's product.
  const name = Math.random().toString(36).slice(2, 12);
  await page.getByLabel(new RegExp(`^${t("name_label")}`)).fill(name);
  await page.getByRole("button", { name: t("save_create") }).click();
  await expect(page.getByText(t("saved_create", { name }))).toBeVisible();

  await page.goto("/foods");
  await page.getByRole("button", { name: t("browse_filter_gaps") }).click();
  await expect(page.getByRole("listitem").filter({ hasText: name })).toContainText(t("browse_gap", { nutrient: t("nutrient_protein") }));
  await setTrackingThroughTheApi(false);
});
