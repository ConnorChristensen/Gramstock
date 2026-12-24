// The recipe screens in every language of the run and at phone width: type a recipe, scale it, find it, change it, delete it.
import { expect, test, type Browser, type Page, type Locator } from "@playwright/test";
import { catalogMessages, recipesMessages, seedProduct, seedRecipe, uniqueName } from "./support.ts";

type Language = "en" | "nl" | "en-XA" | "en-XB";

function languageOf(locale: string | undefined): Language {
  return locale === "nl" || locale === "en-XA" || locale === "en-XB" ? locale : "en";
}

/** Nothing on the page is wider than the screen. */
async function fits(page: Page): Promise<void> {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
}

test("types a recipe with a category made in place, scales it, finds it by ingredient and opens its dish", async ({ page, locale }) => {
  const language = languageOf(locale);
  const t = recipesMessages(language);
  const onions = uniqueName("Onions");
  const beans = uniqueName("Beans");
  const name = uniqueName("Chili");
  await seedProduct(onions, "g");

  await page.goto("/stock");
  await page.getByRole("link", { name: t("title"), exact: true }).filter({ visible: true }).click();
  // The empty editor is drawn by the server: its request for the foods says the browser has taken it over, and typing will stay.
  const ready = page.waitForResponse(/\/api\/catalog\/foods$/u);
  await page.getByRole("link", { name: t("new_recipe") }).first().click();
  await ready;
  await page.getByRole("textbox", { name: t("name_label") }).first().fill(name);
  await page.getByRole("textbox", { name: t("step_text_label", { number: 1 }) }).fill("Fry.");

  await page.getByRole("button", { name: t("add_ingredient_to", { number: 1 }) }).click();
  await page.getByRole("combobox", { name: t("food_label") }).fill(onions);
  await page.getByRole("option", { name: new RegExp(onions) }).first().click();
  await page.getByRole("button", { name: t("add_ingredient_to", { number: 1 }) }).click();
  await page.getByRole("combobox", { name: t("food_label") }).nth(1).fill(beans);
  await page.getByRole("option", { name: t("create_category", { name: beans }) }).click();
  // The new category's unit is chosen in a small box: it must leave the food box its room.
  const widths = async (of: Locator) => (await of.boundingBox())?.width ?? 0;
  expect(await widths(page.getByRole("combobox", { name: t("unit_label", { name: beans }) }))).toBeLessThan(100);
  expect(await widths(page.getByRole("combobox", { name: t("food_label") }).nth(1))).toBeGreaterThan(150);
  const amounts = page.getByRole("list", { name: t("step_ingredients", { number: 1 }) }).locator("input[inputmode=decimal]");
  await amounts.nth(0).fill("200");

  // One amount is still missing: Save says so, and stays off until it is typed.
  const save = page.getByRole("button", { name: t("save"), exact: true });
  await save.click();
  await expect(page.getByText(t("problems_bar", { count: 1 }))).toBeVisible();
  await expect(save).toBeDisabled();
  await fits(page);
  await amounts.nth(1).fill("400");
  await save.click();

  await expect(page).toHaveURL(/\/recipes\/[0-9a-f-]+$/u);
  await expect(page.getByRole("heading", { name })).toBeVisible();
  await fits(page);
  const amount = (grams: number) => new Intl.NumberFormat(language, { style: "unit", unit: "gram" }).format(grams);
  await expect(page.getByRole("cell", { name: amount(400), exact: true })).toBeVisible();
  await page.getByRole("textbox", { name: t("make_label") }).fill("1200");
  await expect(page.getByRole("cell", { name: amount(800), exact: true })).toBeVisible();

  await page.getByRole("link", { name: t("dish_link", { name }) }).click();
  await page.getByRole("link", { name: t("open_recipe") }).click();
  await expect(page.getByRole("heading", { name })).toBeVisible();

  await page.goto("/recipes");
  await page.getByRole("searchbox", { name: t("search_label") }).fill(beans);
  await expect(page.getByRole("link", { name })).toBeVisible();
  await fits(page);
});

test("moves a step by its buttons and, on a wide screen, by dragging it; deletes after one confirmation", async ({ page, locale, isMobile }) => {
  const t = recipesMessages(languageOf(locale));
  const food = uniqueName("Rice");
  const name = uniqueName("Stew");
  const recipe = await seedRecipe(name, await seedProduct(food, "g"));

  await page.goto(`/recipes/${recipe}/edit`);
  const first = page.getByRole("textbox", { name: t("step_text_label", { number: 1 }) });
  await expect(first).toHaveValue("Chop.");
  await page.getByRole("button", { name: t("step_down", { number: 1 }) }).click();
  await expect(first).toHaveValue("Simmer.");

  const handle = page.getByTitle(t("step_drag", { number: 2 }));
  if (isMobile) {
    await expect(handle).toBeHidden();
    await page.getByRole("button", { name: t("step_up", { number: 2 }) }).click();
  } else {
    await handle.dragTo(page.getByRole("group", { name: t("step_title", { number: 1 }) }));
  }
  await expect(first).toHaveValue("Chop.");

  await page.getByRole("button", { name: t("delete_recipe") }).click();
  await page.getByRole("button", { name: t("delete_confirm", { name }) }).click();
  await expect(page).toHaveURL(/\/recipes$/u);
  await expect(page.getByRole("link", { name })).toHaveCount(0);
});

/** A second person's browser, set up like the first one. */
async function anotherPerson(browser: Browser, first: Page, locale: string | undefined): Promise<Page> {
  const viewport = first.viewportSize();
  const baseURL = test.info().project.use.baseURL;
  const context = await browser.newContext({ locale: locale ?? "en", ...(viewport === null ? {} : { viewport }), ...(baseURL === undefined ? {} : { baseURL }) });
  return context.newPage();
}

test("two people edit the same recipe: the second is told, and reloading shows the first's version", async ({ page, browser, locale }) => {
  const language = languageOf(locale);
  const t = recipesMessages(language);
  const name = uniqueName("Soup");
  const recipe = await seedRecipe(name, await seedProduct(uniqueName("Leeks"), "g"));
  const other = await anotherPerson(browser, page, locale);

  const nameBox = (screen: Page) => screen.getByRole("textbox", { name: t("name_label") }).first();
  for (const screen of [page, other]) {
    await screen.goto(`/recipes/${recipe}/edit`);
    await expect(nameBox(screen)).toHaveValue(name);
  }
  await nameBox(page).fill(`${name} thick`);
  await page.getByRole("button", { name: t("save"), exact: true }).click();
  await expect(page.getByRole("heading", { name: `${name} thick` })).toBeVisible();

  await expect(other.getByText(t("changed_title"))).toBeVisible({ timeout: 8000 });
  await nameBox(other).fill(`${name} thin`);
  await other.getByRole("button", { name: t("save"), exact: true }).click();
  await expect(other.getByText(t("refused_changed"))).toBeVisible();

  await other.getByRole("button", { name: t("reload") }).click();
  await expect(nameBox(other)).toHaveValue(`${name} thick`);
  await expect(other.getByText(t("changed_title"))).toHaveCount(0);
  // The dish was renamed with its recipe: the food list shows it under the new name.
  await other.goto("/foods");
  await expect(other.getByRole("link", { name: new RegExp(`${name} thick.*${catalogMessages(language)("browse_kind_product")}`) })).toBeVisible();
  await other.context().close();
});
