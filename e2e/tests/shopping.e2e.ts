// The shopping list (G1, G4, G5) in every language of the run and at phone width: type a list on one screen and tick
// it off on another.
import { expect, test } from "@playwright/test";
import { seedProduct, shoppingMessages, stockMessages, uniqueName } from "./support.ts";

type Language = "en" | "nl" | "en-XA" | "en-XB";

function languageOf(locale: string | undefined): Language {
  return locale === "nl" || locale === "en-XA" || locale === "en-XB" ? locale : "en";
}

test("types a list on one screen and ticks it off on another", async ({ page, browser, locale }) => {
  const language = languageOf(locale);
  const t = shoppingMessages(language);
  const food = uniqueName("Oats");
  const words = uniqueName("Candles");
  await seedProduct(food, "g");

  // Reached from the bar at the bottom on a phone, and from the side bar elsewhere.
  // The box of the line naming this food or these words: a product is shown with its size, so its whole name isn't known here.
  const tickBox = (on: typeof page, name: string) => on.getByRole("listitem").filter({ hasText: name }).getByRole("checkbox");

  await page.goto("/stock");
  await page.getByRole("link", { name: t("title"), exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: t("title") })).toBeVisible();

  const box = page.getByRole("combobox", { name: t("add_placeholder") });
  await box.fill(food);
  await page.getByRole("option").filter({ hasText: food }).click();
  await page.getByLabel(t("amount_label")).fill("500");
  await page.getByRole("button", { name: t("add"), exact: true }).click();
  await expect(tickBox(page, food)).toBeVisible();
  await box.fill(words);
  await box.press("Enter");
  await expect(tickBox(page, words)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

  const other = await (await browser.newContext()).newPage();
  await other.goto("/shopping");
  await tickBox(other, words).click();
  await expect(tickBox(other, words)).toBeChecked();
  // The first screen hears of it by itself (J8).
  await expect(tickBox(page, words)).toBeChecked();
  await expect(tickBox(page, food)).not.toBeChecked();
  await expect(page.getByText(stockMessages(language)("not_live"))).toHaveCount(0);
  await other.context().close();
});
