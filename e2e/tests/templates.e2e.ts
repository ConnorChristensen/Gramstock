// The template editor in every language of the run and at phone width: write a template with all three kinds of part, open it
// again, change it and delete it (E12); read its page; and the recipe list, which says what a template is missing (E8).
import { expect, test, type Page } from "@playwright/test";
import { dateIn, recipesMessages, seedBowlTemplate, seedCategory, seedPackage, seedProduct, seedTemplate, uniqueName } from "./support.ts";

type Language = "en" | "nl" | "en-XA" | "en-XB";

function languageOf(locale: string | undefined): Language {
  return locale === "nl" || locale === "en-XA" || locale === "en-XB" ? locale : "en";
}

/** Nothing on the page is wider than the screen. */
async function fits(page: Page): Promise<void> {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
}

test("writes a template with all three kinds of part, reloads it, changes it and deletes it", async ({ page, locale }) => {
  const t = recipesMessages(languageOf(locale));
  const name = uniqueName("Bowl");
  const sauce = uniqueName("Sauce");
  const eggs = uniqueName("Eggs");
  const soy = uniqueName("Soy");
  const rice = uniqueName("Rice");
  // A product is shown in the person's pattern, its package size after its name (B19), so its part is called that too.
  const soyAmount = new RegExp(t("millilitres_of", { name: soy }).replace(soy, `${soy}.*`), "u");
  const eggPart = new RegExp(`^${eggs}`, "u");
  const gochujang = await seedProduct(uniqueName("Gochujang"), "ml");
  await seedCategory(sauce, [gochujang]);
  await seedProduct(eggs, "g");
  await seedProduct(soy, "ml");
  await seedProduct(rice, "g");

  await page.goto("/recipes");
  // The empty editor is drawn by the server: its request for the foods says the browser has taken it over, and typing will stay.
  const ready = page.waitForResponse(/\/api\/catalog\/foods$/u);
  await page.getByRole("link", { name: t("new_template") }).click();
  await ready;
  await page.getByRole("textbox", { name: t("name_label") }).first().fill(name);

  await page.getByRole("button", { name: t("add_from_category") }).click();
  await page.getByRole("combobox", { name: t("category_label") }).fill(sauce);
  await page.getByRole("option", { name: new RegExp(sauce) }).click();
  const first = page.getByRole("group", { name: sauce, exact: true });
  await first.getByRole("button", { name: t("tick_all") }).click();
  await first.getByRole("button", { name: t("add_to_named_part", { name: sauce }) }).click();
  await first.getByRole("combobox", { name: t("food_label") }).fill(rice);
  await page.getByRole("option", { name: new RegExp(rice) }).click();
  await first.getByRole("textbox", { name: t("amount_either") }).fill("30");

  await page.getByRole("button", { name: t("add_one_food") }).click();
  await page.getByRole("combobox", { name: t("food_label") }).fill(eggs);
  await page.getByRole("option", { name: new RegExp(eggs) }).click();
  await page.getByRole("group", { name: eggPart }).getByRole("textbox", { name: t("amount_grams") }).fill("60");

  await page.getByRole("button", { name: t("add_several_foods") }).click();
  await page.getByRole("textbox", { name: t("part_name_label") }).fill("Garnish");
  await page.getByRole("combobox", { name: t("search_any") }).fill(soy);
  await page.getByRole("option", { name: new RegExp(soy) }).click();

  // The soy has no amount yet: Save says so, and stays off until it is typed.
  const save = page.getByRole("button", { name: t("save"), exact: true });
  await save.click();
  await expect(page.getByText(t("problems_bar", { count: 1 }))).toBeVisible();
  await expect(save).toBeDisabled();
  await fits(page);
  await page.getByRole("textbox", { name: soyAmount }).fill("10");
  await save.click();

  // Saving leads to the template's page, which its name in the list opens too; Edit is there.
  const heading = page.getByRole("heading", { level: 1, name });
  await expect(heading).toBeVisible();
  await expect(page).toHaveURL(/\/recipes\/templates\/[0-9a-f-]+$/u);
  await page.goto("/recipes");
  await page.getByRole("link", { name: new RegExp(name) }).click();
  await expect(heading).toBeVisible();
  const edit = page.getByRole("link", { name: t("edit"), exact: true });
  await edit.click();
  await expect(page.getByRole("heading", { name: t("title_edit", { name }) })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("group", { name: sauce, exact: true }).getByRole("textbox", { name: t("amount_either") })).toHaveValue("30");
  await expect(page.getByRole("group", { name: eggPart }).getByRole("textbox", { name: t("amount_grams") })).toHaveValue("60");
  await expect(page.getByRole("textbox", { name: soyAmount })).toHaveValue("10");
  await fits(page);

  await page.getByRole("button", { name: t("part_up", { name: "Garnish" }) }).click();
  await page.getByRole("button", { name: new RegExp(t("part_remove", { name: eggs }).replace(eggs, `${eggs}( - [^)]*?)?`), "u") }).click();
  await save.click();
  await expect(edit).toBeVisible();
  await edit.click();
  await expect(page.getByRole("group", { name: "Garnish", exact: true })).toBeVisible();
  await expect(page.getByRole("group", { name: eggPart })).toHaveCount(0);

  await page.getByRole("button", { name: t("delete_template") }).click();
  await page.getByRole("button", { name: t("delete_confirm", { name }) }).click();
  await expect(page).toHaveURL(/\/recipes$/u);
  await expect(page.getByRole("link", { name: new RegExp(name) })).toHaveCount(0);
});

test("the recipe list names the missing part, and calls the template cookable once its last food is in", async ({ page, locale }) => {
  const t = recipesMessages(languageOf(locale));
  const name = uniqueName("Bowl");
  const [riceName, tofuName] = [uniqueName("Rice"), uniqueName("Tofu")];
  const [rice, tofu] = [await seedProduct(riceName, "g"), await seedProduct(tofuName, "g")];
  await seedTemplate(name, [rice, tofu]);
  await seedPackage(rice, dateIn(30));

  await page.goto("/recipes");
  const row = page.getByRole("row", { name: new RegExp(name) });
  await expect(row).toContainText(t("per_person"));
  // The product may be followed by its size, so only the name is looked for.
  await expect(row).toContainText(tofuName);
  await expect(row).not.toContainText(riceName);
  await fits(page);

  await seedPackage(tofu, dateIn(30));
  await page.reload();
  await expect(row).toContainText(t("cookable"));
  await page.getByRole("searchbox").fill(tofuName);
  await page.getByRole("button", { name: new RegExp(`^${t("filter_cookable").replace(/[[\]().*+?^$|\\{}]/gu, "\\$&")}`) }).click();
  await expect(row).toBeVisible();
  await expect(page.getByRole("row")).toHaveCount(2);
});

test("a template's page says what the house has for each part, at any multiplier", async ({ page, locale }) => {
  const t = recipesMessages(languageOf(locale));
  const name = uniqueName("Bowl");
  const [riceName, tofuName, salmonName] = [uniqueName("Rice"), uniqueName("Tofu"), uniqueName("Salmon")];
  const [rice, tofu, salmon] = [await seedProduct(riceName, "g"), await seedProduct(tofuName, "g"), await seedProduct(salmonName, "g")];
  await seedBowlTemplate(name, rice, [tofu, salmon]);
  await seedPackage(rice, dateIn(30));
  await seedPackage(tofu, dateIn(3));

  await page.goto("/recipes");
  await page.getByRole("link", { name: new RegExp(name) }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  const table = page.getByRole("table");
  await expect(table.getByText(t("part_to_choose", { count: 1 }))).toHaveCount(1);
  await expect(table.getByRole("row", { name: new RegExp(tofuName) })).toContainText("100");
  // What isn't in the house isn't listed.
  await expect(page.getByText(salmonName)).toHaveCount(0);
  await fits(page);

  const times = page.getByRole("textbox", { name: t("times_label") });
  await times.fill("1.5");
  await expect(table.getByRole("row", { name: new RegExp(tofuName) })).toContainText("150");
  await page.getByRole("button", { name: t("times_more") }).click();
  await expect(times).toHaveValue("2");
  // 1,000 g of rice isn't enough for twelve bowls of 90 g.
  await times.fill("12");
  await expect(table.getByText(t("part_not_enough"))).toHaveCount(1);
  await times.fill("x");
  await expect(page.getByText(t("times_error"))).toBeVisible();
  await fits(page);
  await times.blur();
  await expect(times).toHaveValue("12");

  await table.getByRole("button", { name: new RegExp(tofuName) }).click();
  await expect(page.getByRole("button", { name: t("food_close") })).toBeVisible();
  await expect(page.getByRole("tab", { name: t("tab_stock") })).toBeVisible();
});
