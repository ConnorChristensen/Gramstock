// C2, C2b: make a shelf life, give it to a product, and find it listed as used by that product.
import { expect, test } from "@playwright/test";
import { catalogMessages, seedCategory, seedProduct, uniqueName } from "./support.ts";

const escaped = (text: string) => text.replace(/[[\]().*+?^$|\\{}]/gu, "\\$&");

test("a shelf life made on its page can be picked on a product's form (C2)", async ({ page, locale }) => {
  const t = catalogMessages(locale === "nl" || locale === "en-XA" || locale === "en-XB" ? locale : "en");
  const [cans, beans] = [uniqueName("Cans"), uniqueName("Beans")];
  const product = await seedProduct(beans, "g");

  await page.goto("/foods");
  await page.getByRole("link", { name: t("life_list"), exact: true }).click();
  const name = page.getByRole("textbox", { name: new RegExp(`^${escaped(t("name_label"))}`, "u") });
  // The button is there before the page answers to it.
  await expect(async () => {
    await page.getByRole("button", { name: t("life_add") }).first().click();
    await expect(name).toBeVisible({ timeout: 1000 });
  }).toPass();
  await name.fill(cans);
  // A sealed length no other test or language uses, as no two shelf lives may be the same.
  await page.getByRole("textbox", { name: t("life_field_sealed") }).fill(String(Math.floor(Math.random() * 9000) + 1));
  await page.getByRole("group", { name: t("unit_group", { name: t("life_field_sealed") }) }).getByRole("button", { name: t("life_units_day"), exact: true }).click();
  await page.getByRole("button", { name: t("life_save"), exact: true }).click();
  await expect(page.getByText(t("life_saved", { name: cans }))).toBeVisible();

  await page.goto(`/foods/${product}`);
  await page.getByRole("radio", { name: t("life_mode_type") }).check();
  await page.getByRole("combobox", { name: t("life_legend") }).fill(cans);
  await page.getByRole("option", { name: new RegExp(cans, "u") }).click();
  await page.getByRole("button", { name: t("save_edit") }).click();
  await expect(page.getByRole("button", { name: t("saved_button") })).toBeVisible();

  await page.goto("/foods/shelf-lives");
  await page.getByRole("button", { name: new RegExp(cans, "u") }).click();
  await expect(page.getByRole("link", { name: new RegExp(beans, "u") })).toBeVisible();

  // C2a: a new product put in that product's category starts with what it picked.
  const category = uniqueName("Legumes");
  await seedCategory(category, [product]);
  await page.goto("/foods/new");
  const peas = uniqueName("Peas");
  await page.getByRole("textbox", { name: new RegExp(`^${escaped(t("name_label"))}`, "u") }).first().fill(peas);
  await page.getByRole("button", { name: t("add_parent", { name: peas }) }).click();
  await page.getByLabel(t("categories_search_label")).fill(category);
  await page.getByRole("button", { name: new RegExp(category, "u") }).first().click();
  await expect(page.getByText(t("life_suggested_category", { name: category }))).toBeVisible();
});
