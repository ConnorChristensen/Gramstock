// The recipe screens in every language of the run and at phone width: type a recipe, scale it, find it, change it, delete it.
import { expect, test, type Browser, type Page, type Locator } from "@playwright/test";
import { catalogMessages, dateIn, plannerMessages, recipesMessages, seedPackage, seedProduct, seedRecipe, stockMessages, uniqueName } from "./support.ts";

type Language = "en" | "nl" | "en-XA" | "en-XB";

function languageOf(locale: string | undefined): Language {
  return locale === "nl" || locale === "en-XA" || locale === "en-XB" ? locale : "en";
}

/** Nothing on the page is wider than the screen. */
async function fits(page: Page): Promise<void> {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
}

test("types a recipe with a category made in place, scales it, finds it by ingredient and opens its dish", async ({ page, locale, isMobile }) => {
  const language = languageOf(locale);
  const t = recipesMessages(language);
  const onions = uniqueName("Onions");
  const beans = uniqueName("Beans");
  const name = uniqueName("Chili");
  await seedProduct(onions, "g");

  await page.goto("/stock");
  // A phone has Recipes behind More.
  if (isMobile) {
    await page.getByRole("button", { name: stockMessages(languageOf(locale))("nav_more"), exact: true }).click();
  }
  await page.getByRole("link", { name: t("title"), exact: true }).filter({ visible: true }).click();
  await page.getByRole("link", { name: t("new_recipe") }).first().click();
  // The empty editor is drawn by the server: its request for the foods says the browser has taken it over, and typing will stay.
  const ready = page.waitForResponse(/\/api\/catalog\/foods$/u);
  await page.getByRole("link", { name: t("choose_empty") }).click();
  await ready;
  await page.getByRole("textbox", { name: t("name_label") }).first().fill(name);
  await page.getByRole("button", { name: t("type_main"), exact: true }).click();
  await page.getByRole("textbox", { name: t("step_text_label", { number: 1 }) }).fill("Fry.");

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
  // On a phone the same cell also says what is in stock, under the amount.
  const amountCell = (grams: number) => page.getByRole("cell").getByText(amount(grams), { exact: true });
  await expect(amountCell(400)).toBeVisible();
  await page.getByRole("textbox", { name: t("times_label") }).fill("2");
  await expect(amountCell(800)).toBeVisible();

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

test("says what can be cooked from stock, on the list and on the recipe", async ({ page, locale }) => {
  const language = languageOf(locale);
  const t = recipesMessages(language);
  const have = uniqueName("Lentils");
  const none = uniqueName("Leeks");
  const stocked = await seedProduct(have, "g");
  await seedPackage(stocked, dateIn(30));
  const cookable = uniqueName("Dal");
  const short = uniqueName("Broth");
  const cookableId = await seedRecipe(cookable, stocked);
  const shortId = await seedRecipe(short, await seedProduct(none, "g"));
  const amount = (grams: number) => new Intl.NumberFormat(language, { style: "unit", unit: "gram" }).format(grams);

  await page.goto("/recipes");
  await expect(page.getByRole("row", { name: new RegExp(`${cookable}.*${t("cookable")}`) })).toBeVisible();
  // A product is named with its package size (B19), which the seeded one has.
  const named = `${none} - ${new Intl.NumberFormat(language, { style: "unit", unit: "kilogram" }).format(1)}`;
  await expect(page.getByRole("row", { name: new RegExp(short) })).toContainText(t("missing", { count: 1, names: named }));
  await fits(page);
  await page.getByRole("button", { name: new RegExp(`^${t("filter_cookable").replace(/[[\]().*+?^$|\\{}]/gu, "\\$&")}`) }).click();
  await expect(page.getByRole("link", { name: cookable })).toBeVisible();
  await expect(page.getByRole("link", { name: short })).toHaveCount(0);

  await page.goto(`/recipes/${cookableId}`);
  await expect(page.getByRole("table")).toContainText(`/ ${amount(1000)}`);
  await expect(page.getByText(t("all_in_stock"))).toBeVisible();
  // More than the one package holds.
  await page.getByRole("textbox", { name: t("times_label") }).fill("5");
  await page.getByRole("textbox", { name: t("times_label") }).fill("50");
  await expect(page.getByRole("table")).toContainText(`${amount(10000)} / ${amount(1000)}`);
  await expect(page.getByText(t("foods_missing", { count: 1 }))).toBeVisible();
  await fits(page);

  await page.goto(`/recipes/${shortId}`);
  await expect(page.getByRole("table")).toContainText(`/ ${amount(0)}`);
  await fits(page);
});

test("opens an ingredient's food in a panel and saves a change there, keeping the recipe", async ({ page, locale, isMobile }) => {
  const language = languageOf(locale);
  const t = recipesMessages(language);
  const c = catalogMessages(language);
  const food = uniqueName("Barley");
  const product = await seedProduct(food, "g");
  await seedPackage(product, dateIn(30));
  const recipe = await seedRecipe(uniqueName("Porridge"), product);
  const s = stockMessages(language);

  await page.goto(`/recipes/${recipe}`);
  await page.getByRole("textbox", { name: t("times_label") }).fill("4");
  await page.getByRole("table").getByRole("button", { name: new RegExp(food) }).click();
  // Beside the recipe on a wide screen, over it on a phone.
  const panel = page.getByRole(isMobile ? "dialog" : "complementary", { name: new RegExp(food) });
  // It opens on the stock; the food's form is the other tab.
  await expect(panel.getByRole("button", { name: s("action_label_freeze", { name: food }) })).toBeVisible();
  await panel.getByRole("tab", { name: t("tab_food") }).click();
  const name = panel.getByRole("textbox", { name: c("name_label") }).first();
  await expect(name).toHaveValue(food);
  await fits(page);
  // The form's card takes the panel's width: nothing in it is cut off at the side.
  expect(await name.evaluate((box) => box.getBoundingClientRect().right <= document.documentElement.clientWidth && box.getBoundingClientRect().left >= 0)).toBe(true);
  await name.fill(`${food} pearled`);
  await panel.getByRole("button", { name: c("save_edit") }).click();
  await expect(panel).toHaveAccessibleName(new RegExp(`${food} pearled`));
  await expect(name).toHaveValue(`${food} pearled`);

  // Its stock, with the stock view's own actions, without leaving the recipe.
  await panel.getByRole("tab", { name: t("tab_stock") }).click();
  await expect(panel.getByRole("button", { name: s("action_label_freeze", { name: `${food} pearled` }) })).toBeVisible();
  await fits(page);
  await panel.getByRole("button", { name: s("action_label_used_up", { name: `${food} pearled` }) }).click();
  await expect(panel.getByText(s("food_none_in_stock"))).toBeVisible();
  // What the recipe says is in stock follows. On a phone the panel is over it, so it is read there too, not seen.
  await expect(page.locator("table").first()).toContainText(`/ ${new Intl.NumberFormat(language, { style: "unit", unit: "gram" }).format(0)}`);
  await panel.getByRole("tab", { name: t("tab_food") }).click();
  await expect(name).toHaveValue(`${food} pearled`);

  await panel.getByRole("button", { name: t("food_close") }).click();
  await expect(panel).toHaveCount(0);
  await expect(page.getByRole("table").getByRole("button", { name: new RegExp(`${food} pearled`) })).toBeVisible();
  await expect(page.getByRole("textbox", { name: t("times_label") })).toHaveValue("4");
  await expect(page).toHaveURL(new RegExp(`/recipes/${recipe}$`, "u"));
});

test("pastes a recipe, watches what comes of it and reads it unconverted", async ({ page, locale }) => {
  const language = languageOf(locale);
  const t = recipesMessages(language);
  const flour = uniqueName("Flour");
  const name = uniqueName("Bread");
  await seedProduct(flour, "g");

  await page.goto("/recipes");
  await page.getByRole("link", { name: t("new_recipe") }).first().click();
  await page.getByRole("link", { name: t("choose_paste") }).click();
  await page.getByRole("textbox", { name: t("name_label") }).fill(name);
  const ingredients = page.getByRole("textbox", { name: t("ingredients") });
  await ingredients.fill(`For the dough:\n250 g ${flour}`);
  await expect(page.getByText(t("paste_ingredient_count", { count: 1 }))).toBeVisible();
  await ingredients.fill(`For the dough:\n250 g ${flour}\n2 test fruit, mashed`);
  await expect(page.getByText(t("paste_ingredient_count", { count: 2 }))).toBeVisible();
  await page.getByRole("textbox", { name: t("steps") }).fill("Mash the fruit.\n\nBake.");
  await expect(page.getByText(t("paste_step_count", { count: 2 }))).toBeVisible();
  // The preview shows the recipe as its page will.
  const preview = page.getByRole("region", { name: t("preview") });
  await expect(preview.getByRole("heading", { name })).toBeVisible();
  await expect(preview.getByRole("list", { name: t("step_ingredients", { number: 1 }) })).toContainText("2 test fruit, mashed");
  await expect(preview.getByText(t("not_in_foods"), { exact: true })).toBeVisible();
  await fits(page);
  await page.getByRole("button", { name: t("import_recipe") }).click();

  await expect(page).toHaveURL(/\/recipes\/[0-9a-f-]{36}$/u);
  await expect(page.getByRole("heading", { name })).toBeVisible();
  await expect(page.getByText(t("not_converted"), { exact: true })).toBeVisible();
  await expect(page.getByText(t("not_in_foods"), { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: flour })).toBeVisible();
  await expect(page.getByRole("button", { name: t("copy_original") })).toBeVisible();
  await expect(page.getByRole("link", { name: t("start_cooking") })).toHaveCount(0);
  await expect(page.getByRole("link", { name: t("edit") })).toHaveCount(0);
  await fits(page);

  await page.goto(`${page.url()}/cook`);
  await expect(page.getByText(t("refused_not_converted"))).toBeVisible();

  await page.goto("/recipes");
  await expect(page.getByRole("link", { name: new RegExp(name) })).toContainText(t("not_converted"));
  await fits(page);

  // Planned from its page, it says so and offers no cooking.
  const plan = plannerMessages(language);
  await page.getByRole("link", { name: new RegExp(name) }).click();
  await page.getByRole("link", { name: plan("add_to_plan") }).click();
  const panel = page.getByRole("dialog");
  await expect(panel.getByText(plan("unconverted_meal"))).toBeVisible();
  const amounts = panel.getByRole("group", { name: plan("who_label") }).getByRole("textbox");
  await expect(amounts.first()).toBeVisible();
  for (const box of await amounts.all()) {
    await box.fill("300");
  }
  await panel.locator("button[type=submit]").click();
  await expect(panel).toHaveCount(0);
  const meal = page.locator("[data-slot=meal]").filter({ hasText: name, visible: true });
  await expect(meal).toContainText(plan("unconverted_short"));
  await meal.click();
  await expect(panel.getByText(plan("unconverted_meal"))).toBeVisible();
  // Its Cook opens the editor (the next test goes on from there).
  await expect(panel.getByRole("link", { name: plan("cooked"), exact: true })).toHaveCount(0);
  await expect(panel.getByRole("link", { name: plan("start_cooking") })).toHaveAttribute("href", /\/edit\?meal=[0-9a-f-]{36}&date=\d{4}-\d{2}-\d{2}$/u);
});

test("converts a pasted recipe from its page, part by part, until it can be cooked", async ({ page, locale }) => {
  const language = languageOf(locale);
  const t = recipesMessages(language);
  const flour = uniqueName("Flour");
  const fruit = uniqueName("Fruit");
  const name = uniqueName("Loaf");
  await seedProduct(flour, "g");
  await seedProduct(fruit, "g");

  await page.goto("/recipes/import");
  await page.getByRole("textbox", { name: t("name_label") }).fill(name);
  await page.getByRole("textbox", { name: t("ingredients") }).fill(`1 cup ${flour}\n250 g mystery`);
  await page.getByRole("textbox", { name: t("steps") }).fill("Mix.");
  await page.getByRole("button", { name: t("import_recipe") }).click();

  await page.getByRole("link", { name: t("convert") }).click();
  await expect(page.getByText(t("original_line", { text: `1 cup ${flour}` }))).toBeVisible();
  await expect(page.getByText(t("unfinished_count", { count: 2 }))).toBeVisible();
  await fits(page);
  const amounts = page.getByRole("list", { name: t("step_ingredients", { number: 1 }) }).locator("input[inputmode=decimal]");
  const save = page.getByRole("button", { name: t("save"), exact: true });

  // A pasted recipe has no type until one is chosen here.
  await page.getByRole("button", { name: t("type_side"), exact: true }).click();
  // One line done: it saves, and stays unconverted.
  await amounts.nth(0).fill("120");
  await save.click();
  await expect(page.getByText(t("not_converted"), { exact: true })).toBeVisible();

  // Choosing the food for the other fills in the grams its line states.
  await page.getByRole("link", { name: t("convert") }).click();
  await expect(amounts.nth(0)).toHaveValue("120");
  await page.getByRole("combobox", { name: t("food_label") }).nth(1).fill(fruit);
  await page.getByRole("option", { name: new RegExp(fruit) }).first().click();
  await expect(amounts.nth(1)).toHaveValue("250");
  await save.click();

  await expect(page.getByRole("link", { name: t("start_cooking") })).toBeVisible();
  await expect(page.getByText(t("not_converted"), { exact: true })).toHaveCount(0);
});

test("converts a planned recipe from its meal's Cook button, goes back to the meal and cooks it", async ({ page, locale }) => {
  const language = languageOf(locale);
  const t = recipesMessages(language);
  const plan = plannerMessages(language);
  const flour = uniqueName("Flour");
  const name = uniqueName("Flatbread");
  await seedProduct(flour, "g");

  await page.goto("/recipes/import");
  await page.getByRole("textbox", { name: t("name_label") }).fill(name);
  await page.getByRole("textbox", { name: t("ingredients") }).fill(`1 cup ${flour}`);
  await page.getByRole("textbox", { name: t("steps") }).fill("Bake.");
  await page.getByRole("button", { name: t("import_recipe") }).click();
  await page.getByRole("link", { name: plan("add_to_plan") }).click();
  const panel = page.getByRole("dialog");
  // Until the recipes are read, Add does nothing.
  await expect(panel.getByText(plan("unconverted_meal"))).toBeVisible();
  const amounts = panel.getByRole("group", { name: plan("who_label") }).getByRole("textbox");
  await expect(amounts.first()).toBeVisible();
  for (const box of await amounts.all()) {
    await box.fill("300");
  }
  await panel.locator("button[type=submit]").click();
  await expect(panel).toHaveCount(0);

  const meal = page.locator("[data-slot=meal]").filter({ hasText: name, visible: true });
  await meal.click();
  await panel.getByRole("link", { name: plan("start_cooking") }).click();
  await page.getByRole("list", { name: t("step_ingredients", { number: 1 }) }).locator("input[inputmode=decimal]").fill("120");
  await page.getByRole("button", { name: t("type_snack"), exact: true }).click();
  await page.getByRole("button", { name: t("save"), exact: true }).click();

  // Back on the plan with the meal open, which can now be cooked.
  await expect(page).toHaveURL(/\/plan\?date=[0-9-]+&meal=[0-9a-f-]{36}$/u);
  await expect(panel.getByRole("link", { name: plan("start_cooking") })).toBeVisible();
  await fits(page);
  await panel.getByRole("link", { name: plan("cooked"), exact: true }).click();
  await page.getByRole("button", { name: t("log_save") }).click();
  await expect(page).toHaveURL(/\/plan\?date=[0-9-]+$/u);
  await expect(meal).not.toContainText(plan("unconverted_short"));
  await meal.click();
  await expect(panel.getByRole("button", { name: plan("undo_cooked") })).toBeVisible();
});
