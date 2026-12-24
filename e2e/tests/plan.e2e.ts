// The week plan (F1-F5, F9): planning a recipe from its page, a food and leftovers from a day's cell, changing and
// removing meals. The five projects share one plan, so every test finds its own meals by their names.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { plannerMessages, planToday, seedProduct, seedRecipe, stockMessages, uniqueName } from "./support.ts";

type Language = "en" | "nl" | "en-XA" | "en-XB";

function languageOf(locale: string | undefined): Language {
  return locale === "nl" || locale === "en-XA" || locale === "en-XB" ? locale : "en";
}

/** "Thursday 24", as the screens name a day: the weekday before the number in every language. */
function dayName(date: string, language: Language): string {
  const at = new Date(`${date}T00:00:00Z`);
  const part = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(language, { ...options, timeZone: "UTC" }).format(at);
  return `${part({ weekday: "long" })} ${part({ day: "numeric" })}`;
}

const meals = (page: Page, name: string): Locator => page.locator("[data-slot=meal]").filter({ hasText: name });

test("plans a recipe from its page, sees what is missing, changes the amount and removes it", async ({ page, locale }) => {
  const t = plannerMessages(languageOf(locale));
  const food = uniqueName("Beans");
  const recipe = uniqueName("Stew");
  const id = await seedRecipe(recipe, await seedProduct(food, "g"));

  await page.goto(`/recipes/${id}`);
  await page.getByRole("link", { name: t("add_to_plan") }).click();
  const panel = page.getByRole("dialog", { name: t("add_title") });
  await expect(panel.getByRole("combobox", { name: t("recipe") })).toHaveValue(recipe);
  // The household test adds people meanwhile, so make enough for however many there are.
  await panel.getByRole("textbox", { name: new RegExp(`^${t("make_label")}`, "u") }).fill("20");
  const amounts = panel.getByRole("group", { name: t("who_label") }).getByRole("textbox");
  await expect(amounts.first()).toBeVisible();
  for (const box of await amounts.all()) {
    await box.fill("300");
  }
  await panel.locator("button[type=submit]").click();
  await expect(panel).toHaveCount(0);

  const card = meals(page, recipe);
  await expect(card).toHaveCount(1);
  await expect(card).toContainText(t("missing", { count: 1 }));
  // The address no longer asks to add it again.
  await expect(page).toHaveURL(/\/plan$/u);
  await page.reload();

  await card.click();
  const meal = page.getByRole("dialog");
  await expect(meal.getByText(food)).toBeVisible();
  await meal.getByRole("group", { name: t("who_label") }).getByRole("textbox").first().fill("450");
  await meal.getByRole("button", { name: t("save"), exact: true }).click();
  await expect(meal).toHaveCount(0);

  await card.click();
  await expect(meal.getByRole("group", { name: t("who_label") }).getByRole("textbox").first()).toHaveValue("450");
  await meal.getByRole("button", { name: t("remove") }).click();
  await expect(meal).toHaveCount(0);
  await expect(card).toHaveCount(0);
});

test("adds a food from a day's cell, and moves between weeks", async ({ page, locale }) => {
  const language = languageOf(locale);
  const t = plannerMessages(language);
  const food = uniqueName("Yoghurt");
  await seedProduct(food, "g");
  const day = dayName(await planToday(), language);

  await page.goto("/plan");
  await expect(page.getByRole("heading", { level: 1, name: t("title") })).toBeVisible();
  const slot = "Lunch";
  await page.getByRole("button", { name: t("add_to", { day, slot }) }).click();
  const panel = page.getByRole("dialog", { name: t("add_title_on", { day, slot }) });
  await panel.getByRole("tab", { name: t("food") }).click();
  await panel.getByRole("combobox", { name: t("food") }).fill(food);
  await panel.getByRole("option", { name: new RegExp(food, "u") }).click();
  const amounts = panel.getByRole("group", { name: t("who_label") }).getByRole("textbox");
  for (const box of await amounts.all()) {
    await box.fill("150");
  }
  await panel.locator("button[type=submit]").click();
  await expect(panel).toHaveCount(0);
  await expect(meals(page, food)).toHaveCount(1);

  await page.getByRole("button", { name: t("next_week") }).click();
  await expect(meals(page, food)).toHaveCount(0);
  await page.getByRole("button", { name: t("previous_week") }).click();
  await meals(page, food).click();
  await page.getByRole("dialog").getByRole("button", { name: t("remove") }).click();
  await expect(meals(page, food)).toHaveCount(0);
});

test("saves the meal slots and first day of the week, unchanged", async ({ page, locale }) => {
  const t = plannerMessages(languageOf(locale));
  await page.goto("/settings");
  for (const title of [t("slots_title"), t("week_start_title")]) {
    const card = page.getByRole("form", { name: title });
    await card.getByRole("button", { name: t("save"), exact: true }).click();
    await expect(card.getByText(t("saved"))).toBeVisible();
  }
});

test("reaches the plan from the navigation, and the rest from More on a phone", async ({ page, locale, isMobile }) => {
  const language = languageOf(locale);
  const t = plannerMessages(language);
  const stock = stockMessages(language);
  await page.goto("/stock");
  await page.getByRole("link", { name: t("title"), exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: t("title") })).toBeVisible();
  if (isMobile) {
    await page.getByRole("button", { name: stock("nav_more"), exact: true }).click();
    await page.getByRole("dialog").getByRole("link", { name: stock("settings_title") }).click();
    await expect(page).toHaveURL(/\/settings$/u);
  }
});
