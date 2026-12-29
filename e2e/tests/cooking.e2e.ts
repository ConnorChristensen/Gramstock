// F8 and F8a in every language of the run and at phone width: cook a recipe, see what stock became, undo it and
// see stock as it was.
import { expect, test, type Page } from "@playwright/test";
import { dateIn, recipesMessages, seedPackage, seedProduct, seedRecipe, shelfLifeOfDish, packagesOf, uniqueName } from "./support.ts";

type Language = "en" | "nl" | "en-XA" | "en-XB";

function languageOf(locale: string | undefined): Language {
  return locale === "nl" || locale === "en-XA" || locale === "en-XB" ? locale : "en";
}

/** Says the first person ate it all or some, which puts it on today's plan in the first meal (F15). */
async function ate(page: Page, t: ReturnType<typeof recipesMessages>, grams: string): Promise<void> {
  await page.getByRole("group", { name: t("cooked_who") }).getByRole("textbox").first().fill(grams);
  await page.getByRole("combobox", { name: t("log_meal"), exact: true }).selectOption({ index: 1 });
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
  await expect(page.getByRole("heading", { name: t("log_title") })).toBeVisible();
  await fits(page);
  // The recipe takes 200 g of the 1000 g package, and weighs 200 g until someone weighs it.
  await expect(page.getByRole("textbox", { name: new RegExp(rice, "u") })).toHaveValue("200");
  await ate(page, t, "50");
  await page.getByRole("checkbox", { name: t("cooked_freezer") }).check();
  await page.getByRole("button", { name: t("log_save") }).click();

  // Saved, it is on today's plan.
  await expect(page).toHaveURL(/\/plan\?date=/u);
  await expect(page.locator("[data-slot=meal]").filter({ hasText: name, visible: true })).toBeVisible();
  await page.goto(`/recipes/${recipe}`);
  await expect(page.getByText(t("last_cooked_today"))).toBeVisible();
  await fits(page);
  expect(await packagesOf(product)).toEqual([{ remaining: 800, frozen: false }]);
  expect(await packagesOf(dish)).toEqual([{ remaining: 150, frozen: true }]);

  await page.getByRole("button", { name: t("undo_cook") }).click();
  await expect(page.getByText(t("last_cooked_today"))).toBeHidden();
  expect(await packagesOf(product)).toEqual([{ remaining: 1000, frozen: false }]);
  expect(await packagesOf(dish)).toEqual([]);
});

test("F15: Log a meal is in the navigation, and asks what it was", async ({ page, locale }) => {
  const t = recipesMessages(languageOf(locale));
  const name = uniqueName("Porridge");
  await seedRecipe(name, await seedProduct(uniqueName("Rice"), "g"));

  await page.goto("/stock");
  const link = page.getByRole("link", { name: t("log_title"), exact: true });
  // On a phone it is in the sheet behind More.
  if (!(await link.isVisible())) {
    await page.locator("nav button[aria-haspopup=dialog]").click();
  }
  await link.click();
  await page.getByRole("textbox", { name: t("log_what"), exact: true }).fill(name);
  await page.getByRole("button", { name: new RegExp(name, "u") }).click();
  await expect(page.getByRole("heading", { name: t("log_stock") })).toBeVisible();
  await fits(page);
});

test("F15: logs a meal that only has a name, which is on the plan and in no list of recipes", async ({ page, locale }) => {
  const t = recipesMessages(languageOf(locale));
  const rice = uniqueName("Rice");
  const name = uniqueName("Toast");
  const product = await seedProduct(rice, "g");
  await seedPackage(product, dateIn(30));

  await page.goto("/log");
  await page.getByRole("textbox", { name: t("log_what"), exact: true }).fill(name);
  await page.getByRole("combobox", { name: t("log_else_search") }).fill(rice);
  await page.getByRole("option", { name: new RegExp(rice, "u") }).click();
  await page.getByRole("textbox", { name: new RegExp(rice, "u") }).fill("120");
  await ate(page, t, "120");
  await fits(page);
  await page.getByRole("button", { name: t("log_save") }).click();

  await expect(page).toHaveURL(/\/plan\?date=/u);
  await expect(page.locator("[data-slot=meal]").filter({ hasText: name, visible: true })).toBeVisible();
  expect(await packagesOf(product)).toEqual([{ remaining: 880, frozen: false }]);
  await page.goto("/recipes");
  await expect(page.getByRole("searchbox")).toBeVisible();
  await expect(page.getByRole("link", { name })).toHaveCount(0);
});

test("F15: logs last night's dinner, which goes on yesterday and comes out of stock", async ({ page, locale }) => {
  const t = recipesMessages(languageOf(locale));
  const rice = uniqueName("Rice");
  const name = uniqueName("Porridge");
  const product = await seedProduct(rice, "g");
  await seedPackage(product, dateIn(30));
  const recipe = await seedRecipe(name, product);
  const yesterday = dateIn(-1);

  await page.goto(`/log?recipe=${recipe}`);
  await page.getByRole("combobox", { name: t("log_day") }).selectOption(yesterday);
  await ate(page, t, "200");
  await fits(page);
  await page.getByRole("button", { name: t("log_save") }).click();

  await expect(page).toHaveURL(new RegExp(`/plan\\?date=${yesterday}$`, "u"));
  // On a phone the plan shows one day at a time, which the address chooses.
  await expect(page.locator("[data-slot=meal]").filter({ hasText: name, visible: true })).toBeVisible();
  expect(await packagesOf(product)).toEqual([{ remaining: 800, frozen: false }]);
});

test("E11: cooks in cook mode, keeps the ticks over a reload and changes stock only when the cook is saved", async ({ page, locale }) => {
  const t = recipesMessages(languageOf(locale));
  const rice = uniqueName("Rice");
  const name = uniqueName("Porridge");
  const product = await seedProduct(rice, "g");
  await seedPackage(product, dateIn(30));
  const recipe = await seedRecipe(name, product);
  await shelfLifeOfDish(recipe);

  await page.goto(`/recipes/${recipe}`);
  await page.getByRole("link", { name: t("start_cooking") }).click();
  await expect(page.getByRole("heading", { name: t("cooking_title", { name }) })).toBeVisible();
  await expect(page.getByText(t("cooking_steps_next"))).toBeVisible();
  await fits(page);
  await page.getByRole("checkbox", { name: t("cooking_got") }).check();
  await page.getByRole("checkbox", { name: t("cooking_done") }).first().check();
  const count = t("cooking_done_count", { done: "1", total: "2" });
  await expect(page.getByText(count)).toBeVisible();
  await page.reload();
  await expect(page.getByText(count)).toBeVisible();
  await expect(page.getByRole("checkbox", { name: t("cooking_got") })).toBeChecked();
  await fits(page);
  expect(await packagesOf(product)).toEqual([{ remaining: 1000, frozen: false }]);

  await page.getByRole("link", { name: t("cooked"), exact: true }).click();
  await ate(page, t, "200");
  await page.getByRole("button", { name: t("log_save") }).click();
  await expect(page).toHaveURL(/\/plan\?date=/u);
  expect(await packagesOf(product)).toEqual([{ remaining: 800, frozen: false }]);

  // The next time starts with nothing ticked.
  await page.goto(`/recipes/${recipe}`);
  await page.getByRole("link", { name: t("start_cooking") }).click();
  await expect(page.getByText(t("cooking_steps_next"))).toBeVisible();
});

test("D7a, E8a: a recipe that relies on food past its date warns, and asks before cooking starts", async ({ page, locale }) => {
  const t = recipesMessages(languageOf(locale));
  const rice = uniqueName("Rice");
  const name = uniqueName("Porridge");
  const product = await seedProduct(rice, "g");
  await seedPackage(product, dateIn(-3));
  const recipe = await seedRecipe(name, product);
  await shelfLifeOfDish(recipe);

  await page.goto(`/recipes/${recipe}`);
  await expect(page.getByRole("region", { name: t("past_warning") })).toContainText(rice);
  await fits(page);
  await page.getByRole("link", { name: t("start_cooking") }).click();
  await expect(page.getByRole("heading", { name: t("past_title", { name }) })).toBeVisible();
  await fits(page);

  // Not using it leaves nothing to cook with, and going back forgets the answer.
  await page.getByRole("radio", { name: t("past_leave") }).check();
  await page.getByRole("button", { name: t("past_continue") }).click();
  await expect(page.getByText(t("past_short"))).toBeVisible();
  await fits(page);
  await page.getByRole("link", { name: t("past_back") }).click();
  await page.getByRole("link", { name: t("start_cooking") }).click();
  await page.getByRole("radio", { name: t("past_use"), exact: true }).check();
  await page.getByRole("button", { name: t("past_continue") }).click();
  await expect(page.getByRole("heading", { name: t("cooking_title", { name }) })).toBeVisible();
  await fits(page);

  await page.getByRole("link", { name: t("cooked"), exact: true }).click();
  await ate(page, t, "200");
  await page.getByRole("button", { name: t("log_save") }).click();
  await expect(page).toHaveURL(/\/plan\?date=/u);
  expect(await packagesOf(product)).toEqual([{ remaining: 800, frozen: false }]);

  // Once there is enough in date, nothing is said of the old package.
  await seedPackage(product, dateIn(30));
  await page.goto(`/recipes/${recipe}`);
  await expect(page.getByText(t("all_in_stock"))).toBeVisible();
  await expect(page.getByRole("region", { name: t("past_warning") })).toBeHidden();
  await page.getByRole("link", { name: t("start_cooking") }).click();
  await expect(page.getByRole("heading", { name: t("cooking_title", { name }) })).toBeVisible();
});
