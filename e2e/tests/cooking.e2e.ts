// F8 and F8a in every language of the run and at phone width: cook a recipe, see what stock became, undo it and
// see stock as it was.
import { expect, test, type Page } from "@playwright/test";
import { dateIn, recipesMessages, seedPackage, seedProduct, seedRecipe, shelfLifeOfDish, packagesOf, uniqueName } from "./support.ts";

type Language = "en" | "nl" | "en-XA" | "en-XB";

function languageOf(locale: string | undefined): Language {
  return locale === "nl" || locale === "en-XA" || locale === "en-XB" ? locale : "en";
}

/** Nothing on the page is wider than the screen. */
async function fits(page: Page): Promise<void> {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
}

test("cooks a recipe: stock gives the ingredients and takes the leftovers, and undo puts it all back", async ({ page, locale }) => {
  const t = recipesMessages(languageOf(locale));
  const rice = uniqueName("Rice");
  const name = uniqueName("Porridge");
  const product = await seedProduct(rice, "g");
  await seedPackage(product, dateIn(30));
  const recipe = await seedRecipe(name, product);
  const dish = await shelfLifeOfDish(recipe);

  await page.goto(`/recipes/${recipe}`);
  await page.getByRole("link", { name: t("cooked"), exact: true }).click();
  await expect(page.getByRole("heading", { name: t("cooked_title", { name }) })).toBeVisible();
  await fits(page);
  // The recipe takes 200 g of the 1000 g package, and weighs 200 g until someone weighs it.
  await expect(page.getByRole("textbox", { name: new RegExp(rice, "u") })).toHaveValue("200");
  await page.getByRole("textbox", { name: t("cooked_eaten_label") }).fill("50");
  await page.getByRole("checkbox", { name: t("cooked_freezer") }).check();
  await page.getByRole("button", { name: t("cooked_save") }).click();

  await expect(page).toHaveURL(new RegExp(`/recipes/${recipe}$`, "u"));
  await expect(page.getByText(t("last_cooked_today"))).toBeVisible();
  await fits(page);
  expect(await packagesOf(product)).toEqual([{ remaining: 800, frozen: false }]);
  expect(await packagesOf(dish)).toEqual([{ remaining: 150, frozen: true }]);

  await page.getByRole("button", { name: t("undo_cook") }).click();
  await expect(page.getByText(t("last_cooked_today"))).toBeHidden();
  expect(await packagesOf(product)).toEqual([{ remaining: 1000, frozen: false }]);
  expect(await packagesOf(dish)).toEqual([]);
});
