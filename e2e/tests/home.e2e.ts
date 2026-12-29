// Home (H) in every language of the run and at phone width: the app opens on it, with today's meals and what needs
// using up, and each leads on.
import { expect, test } from "@playwright/test";
import { dateIn, planLeftoverMeals, plannerMessages, seedPackage, seedProduct, seedRecipe, stockMessages, todayMessages, uniqueName } from "./support.ts";

type Language = "en" | "nl" | "en-XA" | "en-XB";

function languageOf(locale: string | undefined): Language {
  return locale === "nl" || locale === "en-XA" || locale === "en-XB" ? locale : "en";
}

test("opens the app on today's meals and what needs using up", async ({ page, locale }) => {
  const language = languageOf(locale);
  const t = todayMessages(language);
  const plan = plannerMessages(language);
  const stock = stockMessages(language);
  const rice = uniqueName("Rice");
  const stale = uniqueName("Yoghurt");
  const name = uniqueName("Risotto");
  const product = await seedProduct(rice, "g");
  await seedPackage(product, dateIn(30));
  await seedPackage(await seedProduct(stale, "g"), dateIn(-2));
  const eater = await planLeftoverMeals(await seedRecipe(name, product), { now: 50, later: 100, extra: 150 });

  await page.goto("/");
  await expect(page).toHaveURL(/\/today$/u);
  await expect(page.getByRole("heading", { level: 1, name: t("title") })).toBeVisible();

  // The cook and, in a later slot, the leftovers from it: the reader is the only one eating.
  const meals = page.locator("[data-slot=today-meal]").filter({ hasText: name });
  await expect(meals).toHaveCount(2);
  await expect(meals.first().getByText(plan("today_yours", { amount: "50 g" }))).toBeVisible();
  await expect(meals.nth(1).getByText(plan("today_batch_today"))).toBeVisible();
  await expect(meals.first().getByText(eater)).toHaveCount(0);
  const attention = page.getByRole("region", { name: t("attention") });
  await expect(attention.getByRole("link").filter({ hasText: stale })).toContainText(stock("badge_overdue"));
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

  await meals.first().getByRole("link", { name: plan("cooked"), exact: true }).click();
  await expect(page).toHaveURL(/\/log\?recipe=/u);
  await page.goto("/today");
  await attention.getByRole("link").filter({ hasText: stale }).click();
  await expect(page).toHaveURL(/\/stock\?filter=overdue$/u);
  await expect(page.getByText(stale)).toBeVisible();
});
