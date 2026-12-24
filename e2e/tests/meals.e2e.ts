// F8 and F8a from the plan, in every language of the run and at phone width: cook a planned meal, eat its
// leftovers, undo both, and see stock and the plan as they were.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { packagesOf, planLeftoverMeals, plannerMessages, recipesMessages, seedPackage, seedProduct, seedRecipe, shelfLifeOfDish, dateIn, uniqueName } from "./support.ts";

type Language = "en" | "nl" | "en-XA" | "en-XB";

function languageOf(locale: string | undefined): Language {
  return locale === "nl" || locale === "en-XA" || locale === "en-XB" ? locale : "en";
}

test("cooks a planned meal, eats its leftovers, and undoes both", async ({ page, locale }) => {
  const plan = plannerMessages(languageOf(locale));
  const cook = recipesMessages(languageOf(locale));
  const rice = uniqueName("Rice");
  const name = uniqueName("Risotto");
  const product = await seedProduct(rice, "g");
  await seedPackage(product, dateIn(30));
  const recipe = await seedRecipe(name, product);
  const dish = await shelfLifeOfDish(recipe);
  // 50 g now, 100 g later, of a batch of 200 g.
  const eater = await planLeftoverMeals(recipe, { now: 50, later: 100, extra: 150 });

  const card = (kind: "kind_cook" | "kind_from_batch"): Locator => page.locator("[data-slot=meal]").filter({ hasText: name }).filter({ hasText: plan(kind) });
  const panel = page.getByRole("dialog");
  const doneCard = async (kind: "kind_cook" | "kind_from_batch", done: boolean) => {
    await expect(card(kind).getByText(plan("done"))).toHaveCount(done ? 1 : 0);
  };

  await page.goto("/plan");
  await card("kind_from_batch").click();
  await expect(panel.getByText(plan("error_batch_not_cooked"))).toBeVisible();
  await page.keyboard.press("Escape");

  await card("kind_cook").click();
  await panel.getByRole("link", { name: plan("start_cooking") }).click();
  await page.getByRole("link", { name: cook("cooked"), exact: true }).click();
  await expect(page.getByRole("heading", { name: cook("cooked_title", { name }) })).toBeVisible();
  await expect(page.getByRole("textbox", { name: cook("cooked_who_label", { name: eater }) })).toHaveValue("50");
  await fits(page);
  await page.getByRole("checkbox", { name: cook("cooked_freezer") }).check();
  await page.getByRole("button", { name: cook("cooked_save") }).click();

  await expect(page).toHaveURL(/\/plan\?date=/u);
  await doneCard("kind_cook", true);
  expect(await packagesOf(product)).toEqual([{ remaining: 800, frozen: false }]);
  expect(await packagesOf(dish)).toEqual([{ remaining: 150, frozen: true }]);

  await card("kind_from_batch").click();
  await panel.getByRole("button", { name: plan("eaten"), exact: true }).click();
  await expect(panel).toHaveCount(0);
  await doneCard("kind_from_batch", true);
  expect(await packagesOf(dish)).toEqual([{ remaining: 50, frozen: true }]);

  // The leftovers are used, so the cook can't be undone yet.
  await card("kind_cook").click();
  await expect(panel.getByText(plan("undo_blocked_leftovers"))).toBeVisible();
  await page.keyboard.press("Escape");
  await card("kind_from_batch").click();
  await panel.getByRole("button", { name: plan("undo_eaten") }).click();
  await expect(panel).toHaveCount(0);
  await doneCard("kind_from_batch", false);
  expect(await packagesOf(dish)).toEqual([{ remaining: 150, frozen: true }]);

  await card("kind_cook").click();
  await panel.getByRole("button", { name: plan("undo_cooked") }).click();
  await expect(panel).toHaveCount(0);
  await doneCard("kind_cook", false);
  expect(await packagesOf(product)).toEqual([{ remaining: 1000, frozen: false }]);
  expect(await packagesOf(dish)).toEqual([]);
});

/** Nothing on the page is wider than the screen. */
async function fits(page: Page): Promise<void> {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
}
