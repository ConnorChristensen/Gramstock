// F14, in every language of the run and at phone width: plan a meal for two from a template, swap a food, cook it and
// find stock right; and take a planned one off again.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { dateIn, dayName, dishOfMeal, isListed, packagesOf, plannerMessages, planToday, recipesMessages, seedBowlTemplate, seedPackage, seedPerson, seedProduct, setDishDates, uniqueName } from "./support.ts";

type Language = "en" | "nl" | "en-XA" | "en-XB";

function languageOf(locale: string | undefined): Language {
  return locale === "nl" || locale === "en-XA" || locale === "en-XB" ? locale : "en";
}

/** The button that adds to today's lunch. */
async function addToLunch(language: Language): Promise<string> {
  return plannerMessages(language)("add_to", { day: dayName(await planToday(), language), slot: "Lunch" });
}

/** Nothing on the page, nor in the panel, is wider than the screen. */
async function fits(page: Page): Promise<void> {
  expect(await page.evaluate(() => [document.documentElement, ...document.querySelectorAll("[role=dialog]")].map((box) => box.scrollWidth - box.clientWidth).filter((extra) => extra > 0))).toEqual([]);
}

/** Leaves only these people ticked: other tests add people to the one household meanwhile. */
async function tickOnly(panel: Locator, who: Locator, name: string): Promise<void> {
  const boxes = who.getByRole("checkbox");
  await expect(boxes.first()).toBeVisible();
  const count = await boxes.count();
  for (let index = 1; index < count; index += 1) {
    await boxes.nth(index).uncheck();
  }
  await who.getByRole("checkbox", { name }).check();
  await expect(panel.locator("button[type=submit]")).toBeEnabled();
}

test("plans a bowl for two from a template, swaps the protein, cooks it and finds stock and leftovers right", async ({ page, locale }) => {
  const language = languageOf(locale);
  const plan = plannerMessages(language);
  const cook = recipesMessages(language);
  const [bowl, rice, tofu, salmon, eater] = [uniqueName("Rice Bowl"), uniqueName("Rice"), uniqueName("Tofu"), uniqueName("Salmon"), uniqueName("Sam")];
  const products = { rice: await seedProduct(rice, "g"), tofu: await seedProduct(tofu, "g"), salmon: await seedProduct(salmon, "g") };
  await seedPackage(products.rice, dateIn(200));
  await seedPackage(products.tofu, dateIn(5));
  await seedPackage(products.salmon, dateIn(20));
  await seedBowlTemplate(bowl, products.rice, [products.salmon, products.tofu]);
  const removePerson = await seedPerson(eater);
  try {
    await page.goto("/plan");
    // Today's lunch: days gone by can be added to as well, without templates.
    await page.getByRole("button", { name: await addToLunch(language) }).first().click();
    const panel = page.getByRole("dialog");
    await panel.getByRole("combobox", { name: plan("recipe") }).fill(bowl);
    await panel.getByRole("option", { name: new RegExp(bowl, "u") }).click();
    await expect(panel.getByRole("heading", { name: plan("bowl_title") })).toBeVisible();
    await tickOnly(panel, panel.getByRole("group", { name: plan("who_label") }), eater);

    // The tofu goes off first; the salmon is swapped in.
    const protein = panel.getByRole("combobox", { name: "Protein" });
    await expect(protein.locator("option:checked")).toContainText(tofu);
    await protein.selectOption({ index: 1 });
    await expect(protein.locator("option:checked")).toContainText(salmon);
    await fits(page);
    await panel.locator("button[type=submit]").click();
    await expect(panel).toHaveCount(0);

    const card = page.locator("[data-slot=meal]").filter({ hasText: bowl });
    await expect(card).toHaveCount(1);
    // Its dish isn't something to choose.
    expect(await isListed(bowl)).toBe(false);
    // It starts on "Leftovers", which has no length yet: values of its own give the leftovers a default date.
    const dish = await dishOfMeal(bowl);
    await setDishDates(dish);

    await card.click();
    await panel.getByRole("link", { name: plan("start_cooking") }).click();
    await page.getByRole("link", { name: cook("cooked"), exact: true }).click();
    await expect(page.getByRole("textbox", { name: cook("log_who_label", { name: eater }) })).toHaveValue("190");
    // 120 g is left over.
    await page.getByRole("textbox", { name: new RegExp(`^${cook("cooked_made_label")}`, "u") }).fill("500");
    await page.getByRole("checkbox", { name: cook("cooked_freezer") }).check();
    await page.getByRole("button", { name: cook("log_save") }).click();
    await expect(page).toHaveURL(/\/plan\?date=/u);
    await expect(card.getByText(plan("done"))).toHaveCount(1);
    expect(await packagesOf(products.rice)).toEqual([{ remaining: 820, frozen: false }]);
    expect(await packagesOf(products.salmon)).toEqual([{ remaining: 800, frozen: false }]);
    expect(await packagesOf(products.tofu)).toEqual([{ remaining: 1000, frozen: false }]);
    expect(await packagesOf(dish)).toEqual([{ remaining: 120, frozen: true }]);
    await page.goto("/stock");
    await expect(page.getByText(bowl).first()).toBeVisible();
  } finally {
    await removePerson();
  }
});

test("a bowl of food that isn't in the house says so, and is taken off the plan again", async ({ page, locale }) => {
  const language = languageOf(locale);
  const plan = plannerMessages(language);
  const [bowl, rice, tofu] = [uniqueName("Rice Bowl"), uniqueName("Rice"), uniqueName("Tofu")];
  await seedBowlTemplate(bowl, await seedProduct(rice, "g"), [await seedProduct(tofu, "g")]);

  await page.goto("/plan");
  await page.getByRole("button", { name: await addToLunch(language) }).first().click();
  const panel = page.getByRole("dialog");
  await panel.getByRole("combobox", { name: plan("recipe") }).fill(bowl);
  await panel.getByRole("option", { name: new RegExp(bowl, "u") }).click();
  await expect(panel.getByRole("note")).toContainText(plan("bowl_not_in_house", { count: 2 }));
  await panel.locator("button[type=submit]").click();
  await expect(panel).toHaveCount(0);

  const card = page.locator("[data-slot=meal]").filter({ hasText: bowl });
  await expect(card).toContainText(plan("missing", { count: 2 }));
  await card.click();
  await expect(panel.getByText(rice)).toBeVisible();
  await panel.getByRole("button", { name: plan("remove") }).click();
  await expect(panel).toHaveCount(0);
  await expect(card).toHaveCount(0);
});

test("a template's page leads to a planned meal", async ({ page, locale }) => {
  const plan = plannerMessages(languageOf(locale));
  const [bowl, rice, tofu] = [uniqueName("Rice Bowl"), uniqueName("Rice"), uniqueName("Tofu")];
  const products = { rice: await seedProduct(rice, "g"), tofu: await seedProduct(tofu, "g") };
  await seedPackage(products.rice, dateIn(200));
  await seedPackage(products.tofu, dateIn(5));
  await seedBowlTemplate(bowl, products.rice, [products.tofu]);

  await page.goto("/recipes");
  await page.getByRole("link", { name: new RegExp(bowl, "u") }).click();
  await page.getByRole("link", { name: plan("add_to_plan") }).click();
  const panel = page.getByRole("dialog");
  await expect(panel.getByRole("combobox", { name: plan("recipe") })).toHaveValue(bowl);
  await expect(panel.getByRole("combobox", { name: "Protein" }).locator("option:checked")).toContainText(tofu);
  await panel.locator("button[type=submit]").click();
  await expect(panel).toHaveCount(0);
  await expect(page).toHaveURL(/\/plan$/u);
  await expect(page.locator("[data-slot=meal]").filter({ hasText: bowl })).toHaveCount(1);
});

test("F15: logs a bowl from a template by saying what went in", async ({ page, locale }) => {
  const language = languageOf(locale);
  const t = recipesMessages(language);
  const [bowl, rice, tofu, salmon] = [uniqueName("Rice Bowl"), uniqueName("Rice"), uniqueName("Tofu"), uniqueName("Salmon")];
  const products = { rice: await seedProduct(rice, "g"), tofu: await seedProduct(tofu, "g"), salmon: await seedProduct(salmon, "g") };
  await seedPackage(products.rice, dateIn(200));
  await seedPackage(products.tofu, dateIn(5));
  await seedPackage(products.salmon, dateIn(20));
  await seedBowlTemplate(bowl, products.rice, [products.salmon, products.tofu]);

  await page.goto("/recipes");
  await page.getByRole("link", { name: new RegExp(bowl, "u") }).filter({ visible: true }).click();
  // In Dutch the navigation's link has the same words.
  await page.locator("a[href^=\"/log?template=\"]").filter({ hasText: t("template_log") }).click();
  // One rice is filled in; the protein is asked.
  await expect(page.getByRole("textbox", { name: new RegExp(rice, "u") })).toHaveValue("90");
  await page.getByRole("group", { name: "Protein" }).getByRole("button", { name: new RegExp(tofu, "u") }).click();
  await page.getByRole("textbox", { name: new RegExp(tofu, "u") }).fill("100");
  await page.getByRole("group", { name: t("cooked_who") }).getByRole("textbox").first().fill("190");
  await page.getByRole("combobox", { name: t("log_meal"), exact: true }).selectOption({ index: 1 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await page.getByRole("button", { name: t("log_save") }).click();

  await expect(page).toHaveURL(/\/plan\?date=/u);
  await expect(page.locator("[data-slot=meal]").filter({ hasText: bowl, visible: true })).toBeVisible();
  expect(await packagesOf(products.rice)).toEqual([{ remaining: 910, frozen: false }]);
  expect(await packagesOf(products.tofu)).toEqual([{ remaining: 900, frozen: false }]);
  expect(await packagesOf(products.salmon)).toEqual([{ remaining: 1000, frozen: false }]);
  expect(await isListed(bowl)).toBe(false);
});
