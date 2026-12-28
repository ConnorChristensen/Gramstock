// The template editor in every language of the run and at phone width: write a template of groups, open it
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

test("writes a template of groups, reloads it, changes it and deletes it", async ({ page, locale }) => {
  const t = recipesMessages(languageOf(locale));
  const name = uniqueName("Bowl");
  const sauce = uniqueName("Sauce");
  const eggs = uniqueName("Eggs");
  const soy = uniqueName("Soy");
  const rice = uniqueName("Rice");
  const miso = uniqueName("Miso");
  // A product is shown in the person's pattern, its package size after its name (B19), so what names it is called that too.
  const labelled = (text: string, product: string) => new RegExp(`^${text.replace(/[[\]().*+?^$|\\{}]/gu, "\\$&").replace(product, `${product}.*?`)}$`, "u");
  const soyAmount = labelled(t("millilitres_of", { name: soy }), soy);
  const eggAmount = labelled(t("grams_of", { name: eggs }), eggs);
  const misoId = await seedProduct(miso, "ml");
  // A category that holds a category that holds one too: the sauce folds open to ticks under a heading.
  const hot = await seedCategory(uniqueName("Hot"), [await seedProduct(uniqueName("Gochujang"), "ml")]);
  await seedCategory(sauce, [await seedCategory(uniqueName("Chili"), [hot]), misoId]);
  await seedProduct(eggs, "g");
  await seedProduct(soy, "ml");
  await seedProduct(rice, "g");

  await page.goto("/recipes");
  await page.getByRole("link", { name: t("new_template") }).click();
  await page.getByRole("textbox", { name: t("name_label") }).first().fill(name);
  await page.getByRole("button", { name: t("type_snack"), exact: true }).click();
  const save = page.getByRole("button", { name: t("save"), exact: true });
  await expect(save).toBeDisabled();
  await expect(page.getByText(t("bar_new_group"))).toBeVisible();

  const search = (who: string) => page.getByRole("combobox", { name: t("add_to_named_group", { who }) });
  const add = async (who: string, food: string) => {
    await search(who).fill(food);
    await page.getByRole("option", { name: new RegExp(`^${food}`, "u") }).click();
  };
  await add(t("new_group"), sauce);
  const first = page.getByRole("group", { name: sauce, exact: true });
  await first.getByRole("textbox", { name: t("millilitres_of", { name: sauce }) }).fill("30");
  await first.getByRole("checkbox", { name: new RegExp(`^${miso}`, "u") }).uncheck();
  await add(sauce, rice);
  await expect(first.getByText(t("amount_either"))).toBeVisible();

  await page.getByRole("button", { name: t("add_group") }).click();
  await add(t("new_group"), eggs);
  await page.getByRole("textbox", { name: eggAmount }).fill("60");

  await page.getByRole("button", { name: t("add_group") }).click();
  await page.getByRole("textbox", { name: t("name_of_group") }).fill("Garnish");
  await add("Garnish", soy);

  // The soy has no amount yet: that is said at once, and Save stays off until it is typed.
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
  // The list filters by type, each with how many it holds.
  const type = (label: string) => page.getByRole("button", { name: new RegExp(`^${label.replace(/[[\]().*+?^$|\\{}]/gu, "\\$&")} ?[0-9]`, "u") });
  await type(t("type_side")).click();
  await expect(page.getByRole("link", { name: new RegExp(name) })).toHaveCount(0);
  await type(t("type_snack")).click();
  await expect(page.getByRole("link", { name: new RegExp(name) })).toBeVisible();
  await fits(page);
  await page.getByRole("link", { name: new RegExp(name) }).click();
  await expect(heading).toBeVisible();
  const edit = page.getByRole("link", { name: t("edit"), exact: true });
  await edit.click();
  await expect(page.getByRole("heading", { name: t("title_edit", { name }) })).toBeVisible();
  await page.reload();
  await first.getByRole("button", { name: t("row_unfold", { name: sauce }) }).click();
  await expect(first.getByRole("checkbox", { name: new RegExp(`^${miso}`, "u") })).not.toBeChecked();
  await expect(first.getByRole("textbox", { name: t("millilitres_of", { name: sauce }) })).toHaveValue("30");
  await expect(page.getByRole("textbox", { name: eggAmount })).toHaveValue("60");
  await expect(page.getByRole("textbox", { name: soyAmount })).toHaveValue("10");
  await fits(page);

  await page.getByRole("button", { name: t("part_up", { name: "Garnish" }) }).click();
  await page.getByRole("button", { name: t("part_remove", { name: eggs }), exact: true }).click();
  await save.click();
  await expect(edit).toBeVisible();
  await edit.click();
  await expect(page.getByRole("group", { name: "Garnish", exact: true })).toBeVisible();
  await expect(page.getByRole("group", { name: eggs, exact: true })).toHaveCount(0);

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
