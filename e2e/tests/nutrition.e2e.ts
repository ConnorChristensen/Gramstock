// Turning nutrition on, typing a food's values from the pack, and turning it off again (A4, B3, L5). On a host of its
// own, one project after another (see `playwright.config.ts`): there is one person, and the switch changes every screen.
import type { ContractRouterClient } from "@orpc/contract";
import { createORPCClient } from "@orpc/client";
import { OpenAPILink } from "@orpc/openapi-client/fetch";
import { expect, test } from "@playwright/test";
import { catalogContract } from "@gramstock/catalog-contract/routes";
import { nutritionContract } from "@gramstock/nutrition-contract/routes";
import { nutritionMessages } from "@gramstock/nutrition-ui/messages";
import { FoodId, newId } from "@gramstock/shared/ids";
import { NUTRITION_HOST_URL } from "../playwright.config.ts";
import { catalogMessages, stockMessages, uniqueName } from "./support.ts";

type Language = "en" | "nl" | "en-XA" | "en-XB";

function languageOf(locale: string | undefined): Language {
  return locale === "nl" || locale === "en-XA" || locale === "en-XB" ? locale : "en";
}

const catalog: ContractRouterClient<typeof catalogContract> = createORPCClient(new OpenAPILink(catalogContract, { url: `${NUTRITION_HOST_URL}/catalog` }));
const nutrition: ContractRouterClient<typeof nutritionContract> = createORPCClient(new OpenAPILink(nutritionContract, { url: `${NUTRITION_HOST_URL}/nutrition` }));

test("turns nutrition on, keeps what is typed from the pack, and shows none of it once off", async ({ page, locale }) => {
  const language = languageOf(locale);
  const t = catalogMessages(language);
  const nt = nutritionMessages(language);
  const food = newId(FoodId);
  await catalog.createFood({ kind: "product", id: food, name: uniqueName("Oats"), measure: "g", package_size: 500 });
  const { updated_at } = await nutrition.getSettings();
  await nutrition.updateSettings({ tracking: false, expected_updated_at: updated_at });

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
