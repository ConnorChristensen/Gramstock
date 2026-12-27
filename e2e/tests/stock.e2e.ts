// The main flows of the stock and food screens, in every language of the run: add packages, open, freeze, use up, read overdue,
// browse the food tree, move between screens. Labels come from the screens' own messages for the run's language.
import { expect, test } from "@playwright/test";
import { catalogMessages, dateIn, seedCategory, seedPackage, seedProduct, stockMessages, uniqueName, rowDetails } from "./support.ts";

type Language = "en" | "nl" | "en-XA" | "en-XB";

function languageOf(locale: string | undefined): Language {
  return locale === "nl" || locale === "en-XA" || locale === "en-XB" ? locale : "en";
}

test("opens, freezes and uses up a package, and reads overdue from the date", async ({ page, locale }) => {
  const t = stockMessages(languageOf(locale));
  const name = uniqueName("Milk");
  const food = await seedProduct(name);
  await seedPackage(food, dateIn(-2));
  await seedPackage(food, dateIn(60));

  await page.goto("/stock");
  await page.getByRole("searchbox", { name: t("search_label") }).fill(name);
  const row = page.getByRole("button", { name: rowDetails(t, name) });
  await expect(row).toBeVisible();
  // The past date tints the row and the screen-reader text says why.
  await expect(page.getByRole("row", { name: new RegExp(t("count_overdue", { count: 1 })) })).toHaveCount(1);

  await row.click();
  await expect(page.getByRole("button", { name: t("action_label_open", { name }) })).toHaveCount(2);
  await page.getByRole("button", { name: t("action_label_open", { name }) }).first().click();
  await expect(page.getByRole("button", { name: t("action_label_open", { name }) })).toHaveCount(1);
  await expect(page.getByText(t("package_opened"), { exact: true })).toBeVisible();

  await page.getByRole("button", { name: t("action_label_freeze", { name }) }).first().click();
  await expect(page.getByRole("button", { name: t("action_label_thaw", { name }) })).toHaveCount(1);

  // The frozen package is last in the order packages are used, so the first "used up" is the sealed one: nothing is left in the cupboard.
  await expect(page.getByRole("button", { name: t("action_label_used_up", { name }) })).toHaveCount(2);
  await page.getByRole("button", { name: t("action_label_used_up", { name }) }).first().click();
  // Only the frozen package is left, which its row says.
  await expect(page.getByRole("button", { name: t("action_label_used_up", { name }) })).toHaveCount(1);
  await expect(page.getByText(t("some_frozen"), { exact: true })).toHaveCount(1);
});

test("adds packages by typing the date as printed", async ({ page, locale }) => {
  const t = stockMessages(languageOf(locale));
  const name = uniqueName("Rice");
  await seedProduct(name, "g");

  await page.goto("/stock");
  await page.getByRole("button", { name: t("add_button") }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("searchbox", { name: t("add_product_label") }).fill(name);
  await dialog.getByRole("button", { name: new RegExp(name) }).click();
  await dialog.getByLabel(t("add_date_label_best_before")).fill("010133");
  await dialog.getByRole("button", { name: t("add_submit") }).click();
  await expect(dialog).toBeHidden();

  await page.getByRole("searchbox", { name: t("search_label") }).fill(name);
  await expect(page.getByRole("button", { name: rowDetails(t, name) })).toBeVisible();
});

test("browses the food tree: a category opens to its members, which name their categories", async ({ page, locale, isMobile }) => {
  const language = languageOf(locale);
  const t = catalogMessages(language);
  const name = uniqueName("Cheese");
  const categoryName = uniqueName("Dairy");
  const food = await seedProduct(name);
  await seedCategory(categoryName, [food]);

  await page.goto("/stock");
  // On a phone the food list is in the sheet behind More.
  if (isMobile) {
    await page.getByRole("button", { name: stockMessages(language)("nav_more"), exact: true }).click();
  }
  await page.getByRole("link", { name: t("browse_title"), exact: true }).filter({ visible: true }).click();
  await expect(page).toHaveURL(/\/foods$/u);
  await expect(page.getByText(name)).toHaveCount(0);
  await page.getByRole("button", { name: t("browse_expand", { name: categoryName }) }).click();
  await expect(page.getByRole("link", { name: new RegExp(name) })).toBeVisible();
  await expect(page.getByText(t("browse_in_categories", { names: categoryName }))).toBeVisible();
  await page.getByRole("link", { name: new RegExp(name) }).click();
  await expect(page).toHaveURL(/\/foods\/[0-9a-f-]+$/u);
});

test("the page is written in the run's direction", async ({ page, locale }) => {
  await page.goto("/stock");
  await expect(page.locator("html")).toHaveAttribute("dir", languageOf(locale) === "en-XB" ? "rtl" : "ltr");
  await expect(page.locator("html")).toHaveAttribute("lang", languageOf(locale));
});
