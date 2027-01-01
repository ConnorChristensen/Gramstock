// Turning nutrition on, typing a food's values from the pack, and turning it off again (A4, B3, L5). On a host of its
// own, one project after another (see `playwright.config.ts`): there is one person, and the switch changes every screen.
// For the same reason the tests of this file run in order.
import type { ContractRouterClient } from "@orpc/contract";
import { createORPCClient } from "@orpc/client";
import { OpenAPILink } from "@orpc/openapi-client/fetch";
import { expect, test } from "@playwright/test";
import { catalogContract } from "@gramstock/catalog-contract/routes";
import { nutritionContract } from "@gramstock/nutrition-contract/routes";
import { identityContract } from "@gramstock/identity-contract/routes";
import { plannerContract } from "@gramstock/planner-contract/routes";
import { recipesContract } from "@gramstock/recipes-contract/routes";
import { stockContract } from "@gramstock/stock-contract/routes";
import { nutritionMessages } from "@gramstock/nutrition-ui/messages";
import { addDays } from "@gramstock/shared/dates";
import { FoodId, newId, PackageId, PlanEntryId, RecipeId, RecipeIngredientId, RecipeStepId, RecipeTemplateId, RecipeTemplatePartId } from "@gramstock/shared/ids";
import { NUTRITION_HOST_URL } from "../playwright.config.ts";
import { catalogMessages, plannerMessages, recipesMessages, stockMessages, uniqueBarcode, uniqueName } from "./support.ts";

type Language = "en" | "nl" | "en-XA" | "en-XB";

function languageOf(locale: string | undefined): Language {
  return locale === "nl" || locale === "en-XA" || locale === "en-XB" ? locale : "en";
}

const catalog: ContractRouterClient<typeof catalogContract> = createORPCClient(new OpenAPILink(catalogContract, { url: `${NUTRITION_HOST_URL}/catalog` }));
const nutrition: ContractRouterClient<typeof nutritionContract> = createORPCClient(new OpenAPILink(nutritionContract, { url: `${NUTRITION_HOST_URL}/nutrition` }));

const stock: ContractRouterClient<typeof stockContract> = createORPCClient(new OpenAPILink(stockContract, { url: `${NUTRITION_HOST_URL}/stock` }));

const recipes: ContractRouterClient<typeof recipesContract> = createORPCClient(new OpenAPILink(recipesContract, { url: `${NUTRITION_HOST_URL}/recipes` }));

const planner: ContractRouterClient<typeof plannerContract> = createORPCClient(new OpenAPILink(plannerContract, { url: `${NUTRITION_HOST_URL}/planner` }));

const identity: ContractRouterClient<typeof identityContract> = createORPCClient(new OpenAPILink(identityContract, { url: `${NUTRITION_HOST_URL}/identity` }));

test.describe.configure({ mode: "serial" });

async function setTrackingThroughTheApi(tracking: boolean): Promise<void> {
  const { updated_at } = await nutrition.getSettings();
  await nutrition.updateSettings({ tracking, expected_updated_at: updated_at });
}

test("turns nutrition on, keeps what is typed from the pack, and shows none of it once off", async ({ page, locale }) => {
  const language = languageOf(locale);
  const t = catalogMessages(language);
  const nt = nutritionMessages(language);
  const food = newId(FoodId);
  await catalog.createFood({ kind: "product", id: food, name: uniqueName("Oats"), measure: "g", package_size: 500 });
  await setTrackingThroughTheApi(false);

  const section = page.getByText(t("nutrition_legend", { unit: "g" }));
  const box = (name: string) => page.getByRole("textbox", { name });
  const decimal = language === "nl" ? "13,5" : "13.5";
  const openSettings = async () => {
    await page.goto("/settings");
    await page.getByRole("tab", { name: stockMessages(language)("settings_tab_personal") }).click();
  };
  const card = page.getByRole("form", { name: nt("nutrition_title") });
  const setTracking = async (on: boolean) => {
    await openSettings();
    await card.getByRole("switch").setChecked(on);
    await card.getByRole("button", { name: nt("save") }).click();
    await expect(card.getByText(nt("saved"))).toBeVisible();
  };

  await page.goto(`/foods/${food}`);
  await expect(page.getByRole("button", { name: t("save_edit") })).toBeVisible();
  await expect(section).toHaveCount(0);

  await setTracking(true);
  await expect(page.getByRole("form", { name: nt("energy_title") })).toBeVisible();

  await page.goto(`/foods/${food}`);
  await section.click();
  await box(t("nutrient_energy_kcal")).fill("370");
  await box(t("nutrient_protein")).fill(decimal);
  await box(t("nutrient_salt")).fill("0");
  await page.getByRole("button", { name: t("save_edit") }).click();
  await expect(page.getByRole("button", { name: t("saved_button") })).toBeVisible();

  await page.reload();
  await section.click();
  await expect(box(t("nutrient_energy_kcal"))).toHaveValue("370");
  await expect(box(t("nutrient_protein"))).toHaveValue(decimal);
  await expect(box(t("nutrient_salt"))).toHaveValue("0");
  await expect(box(t("nutrient_sugars"))).toHaveValue("");

  await setTracking(false);
  await expect(page.getByRole("form", { name: nt("energy_title") })).toHaveCount(0);
  await page.goto(`/foods/${food}`);
  await expect(page.getByRole("button", { name: t("save_edit") })).toBeVisible();
  await expect(section).toHaveCount(0);
});

test("fills a loose food's values from a search of USDA's foods (B4)", async ({ page, locale }) => {
  const t = catalogMessages(languageOf(locale));
  await setTrackingThroughTheApi(true);
  const food = newId(FoodId);
  await catalog.createFood({ kind: "product", id: food, name: uniqueName("Testfruit"), measure: "g", loose: true });
  const box = (name: string) => page.getByRole("textbox", { name });
  const section = page.getByText(t("nutrition_legend", { unit: "g" }));

  await page.goto(`/foods/${food}`);
  await section.click();
  await page.getByRole("button", { name: t("usda_open") }).click();
  const search = page.getByLabel(t("usda_search_label"));
  await search.fill("testfruit raw");
  await search.press("Enter");
  await page.getByRole("button", { name: "Testfruit, raw" }).click();
  await expect(box(t("nutrient_energy_kcal"))).toHaveValue("97");
  await expect(box(t("nutrient_sugars"))).toHaveValue("");
  await page.getByRole("button", { name: t("save_edit") }).click();
  await expect(page.getByRole("button", { name: t("saved_button") })).toBeVisible();

  await page.reload();
  await section.click();
  await expect(box(t("nutrient_energy_kcal"))).toHaveValue("97");
  await expect(box(t("nutrient_protein"))).toHaveValue(new Intl.NumberFormat(locale).format(0.5));
  await setTrackingThroughTheApi(false);
});

test("fills a scanned product's values from its label, and lists it as lacking the one the label hasn't (B3, B11)", async ({ page, locale }) => {
  const t = catalogMessages(languageOf(locale));
  await setTrackingThroughTheApi(true);
  // The stand-in (e2e/stub) knows barcodes that start with 99999 as "Test Cola".
  const code = `99999${uniqueBarcode().slice(5)}`;
  const box = (name: string) => page.getByRole("textbox", { name });

  await page.goto(`/foods/new?barcode=${code}`);
  await expect(page.getByText(t("lookup_found"), { exact: true })).toBeVisible();
  await expect(box(t("nutrient_energy_kcal"))).toHaveValue("42");
  await expect(box(t("nutrient_protein"))).toHaveValue("");
  await expect(box(t("nutrient_carbohydrate"))).toHaveValue("");
  const check = t("nutrition_carbohydrate_check", { amount: new Intl.NumberFormat(locale, { style: "unit", unit: "gram" }).format(10.6) });
  await expect(page.getByText(check)).toBeVisible();
  await box(t("nutrient_carbohydrate")).fill("10");
  await expect(page.getByText(check)).toHaveCount(0);
  // Random all through, so the check for look-alike names (B15) doesn't take it for another project's product.
  const name = Math.random().toString(36).slice(2, 12);
  await page.getByLabel(new RegExp(`^${t("name_label")}`)).fill(name);
  await page.getByRole("button", { name: t("save_create") }).click();
  await expect(page.getByText(t("saved_create", { name }))).toBeVisible();

  await page.goto("/foods");
  await page.getByRole("button", { name: t("browse_filter_gaps") }).click();
  await expect(page.getByRole("listitem").filter({ hasText: name })).toContainText(t("browse_gap", { nutrient: t("nutrient_protein") }));
  await setTrackingThroughTheApi(false);
});

test("shows a category's range from the bars in the house, and widens it with the next one (B5, B5a)", async ({ page, locale }) => {
  const language = languageOf(locale);
  const t = catalogMessages(language);
  await setTrackingThroughTheApi(true);
  const category = newId(FoodId);
  await catalog.createFood({ kind: "category", id: category, name: uniqueName("Chocolate"), measure: "g" });
  const bar = async (energy: number) => {
    const id = newId(FoodId);
    await catalog.createFood({ kind: "product", id, name: uniqueName(`Bar ${String(energy)}`), measure: "g", package_size: 100, parents: [{ kind: "existing", id: category }] });
    await nutrition.setFoodValues({ food_id: id, values: [{ code: "energy_kcal", per_100: energy, source: "label" }], expected_updated_at: null });
    return id;
  };
  const first = await bar(510);
  const second = await bar(600);
  const addToStock = async (product_id: FoodId) => {
    await stock.addPackages({ product_id, ids: [newId(PackageId)], date: "2099-01-01" });
  };
  // Its accessible name is the title, so it is found apart from the boxes of a product.
  const section = page.getByRole("region", { name: t("category_nutrition_title", { unit: "g" }) });
  const energy = (min: number, max: number) => {
    const format = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
    return `${min === max ? format.format(min) : format.formatRange(min, max)} kcal`;
  };

  await page.goto(`/foods/${category}`);
  await expect(section).toContainText(t("category_nutrition_no_stock", { count: 2, part: "" }));
  await expect(section.getByRole("definition").first()).toHaveText(energy(510, 600));
  await expect(section.getByRole("definition").nth(1)).toHaveText(t("nutrition_unknown"));

  await addToStock(first);
  await page.reload();
  await expect(section).toContainText(t("category_nutrition_stock", { count: 1, part: "" }));
  await expect(section.getByRole("definition").first()).toHaveText(energy(510, 510));

  await addToStock(second);
  await page.reload();
  await expect(section).toContainText(t("category_nutrition_stock", { count: 2, part: "" }));
  await expect(section.getByRole("definition").first()).toHaveText(energy(510, 600));
  await section.getByText(t("category_nutrition_used")).click();
  await expect(section.getByText(energy(600, 600), { exact: true })).toBeVisible();
  await setTrackingThroughTheApi(false);
});

test("a product with no values uses its category's defaults, and follows them until it has its own (B5b)", async ({ page, locale }) => {
  const t = catalogMessages(languageOf(locale));
  await setTrackingThroughTheApi(true);
  const category = newId(FoodId);
  const product = newId(FoodId);
  const name = uniqueName("Sprouts");
  await catalog.createFood({ kind: "category", id: category, name, measure: "g" });
  await catalog.createFood({ kind: "product", id: product, name: uniqueName("Sprouts 500 g"), measure: "g", package_size: 500, parents: [{ kind: "existing", id: category }] });
  const energy = page.getByRole("textbox", { name: t("nutrient_energy_kcal") });
  const save = async () => {
    await page.getByRole("button", { name: t("save_edit") }).click();
    await expect(page.getByRole("button", { name: t("saved_button") })).toBeVisible();
  };

  await page.goto(`/foods/${category}`);
  await energy.fill("43");
  await save();
  const range = page.getByRole("region", { name: t("category_nutrition_title", { unit: "g" }) });
  await expect(range).toContainText(t("category_nutrition_all_defaults", { count: 1 }));

  await page.goto(`/foods/${product}`);
  await page.getByText(t("nutrition_legend", { unit: "g" })).click();
  await expect(page.getByText(t("nutrition_from_product", { names: name }))).toBeVisible();
  await expect(energy).toHaveValue("");
  await expect(energy).toHaveAttribute("placeholder", "43");
  await energy.fill("50");
  await save();

  await page.goto(`/foods/${category}`);
  await expect(range.getByRole("definition").first()).toContainText("50");
  await setTrackingThroughTheApi(false);
});

test("shows a recipe's and a template's nutrition as ranges, naming what has no value (E1a, E4, E6, E12)", async ({ page, locale }) => {
  const language = languageOf(locale);
  const t = nutritionMessages(language);
  await setTrackingThroughTheApi(true);
  const category = newId(FoodId);
  await catalog.createFood({ kind: "category", id: category, name: uniqueName("Chocolate"), measure: "g" });
  const product = async (name: string, energy: number, parents: FoodId[] = []) => {
    const id = newId(FoodId);
    await catalog.createFood({ kind: "product", id, name: uniqueName(name), measure: "g", package_size: 100, parents: parents.map((parent) => ({ kind: "existing", id: parent })) });
    await nutrition.setFoodValues({ food_id: id, values: [{ code: "energy_kcal", per_100: energy, source: "label" }], expected_updated_at: null });
    return id;
  };
  const oats = await product("Oats", 400);
  await product("Bar 500", 500, [category]);
  await product("Bar 600", 600, [category]);
  const recipe_id = newId(RecipeId);
  const step = newId(RecipeStepId);
  const line = (food_id: FoodId) => ({ id: newId(RecipeIngredientId), step_id: step, food_id, amount: 100, optional: false, note: null });
  // "No cooking" (E3): 100 g of each, so 200 g finished, and 450 to 500 kcal in every 100 g of it.
  await recipes.createRecipe({ id: recipe_id, output_food_id: newId(FoodId), name: uniqueName("Muesli"), type: "main", no_cooking: true, steps: [{ id: step, text: "Mix." }], ingredients: [line(oats), line(category)] });

  const format = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
  const card = page.getByRole("region", { name: t("nutrition_card") });
  await page.goto(`/recipes/${recipe_id}`);
  await expect(card).toContainText(`${t("recipe_per")} ${t("recipe_range")}`);
  await expect(card.getByRole("definition").first()).toHaveText(`${format.formatRange(450, 500)} kcal`);
  // No food has protein: the range is all they could hold, and each is listed with what it could add (E6).
  const grams = new Intl.NumberFormat(locale, { style: "unit", unit: "gram", maximumFractionDigits: 1 });
  await expect(card.getByRole("definition").nth(1)).toHaveText(grams.formatRange(0, 100));
  await card.getByText(t("missing_fold")).click();
  await expect(card.getByRole("listitem").filter({ hasText: /Test Oats/ })).toContainText(grams.format(50));
  await card.getByText(t("ranges_fold")).click();
  // A name in the card opens its food beside the recipe, or over it on a phone.
  await card.getByRole("button", { name: /Test Oats/ }).first().click();
  const panel = page.getByRole("complementary", { name: /Test Oats/ }).or(page.getByRole("dialog", { name: /Test Oats/ }));
  await expect(panel).toBeVisible();
  await panel.getByRole("button", { name: recipesMessages(language)("food_close") }).click();
  await expect(card.getByText(t("range_adds_recipe", { energy: `${format.format(50)} kcal` }))).toBeVisible();
  // In all that is made: 200 g, then 400 g at 2x.
  await card.getByRole("tab", { name: t("tab_whole") }).click();
  await expect(card.getByRole("definition").first()).toHaveText(`${format.formatRange(900, 1000)} kcal`);
  await expect(card.getByText(t("range_adds_recipe_whole", { energy: `${format.format(100)} kcal` }))).toBeVisible();
  await page.getByRole("button", { name: recipesMessages(language)("times_more") }).click();
  await expect(card.getByRole("definition").first()).toHaveText(`${format.formatRange(1800, 2000)} kcal`);
  await card.getByRole("tab", { name: t("tab_per_100") }).click();
  await expect(card.getByRole("definition").first()).toHaveText(`${format.formatRange(450, 500)} kcal`);

  const template_id = newId(RecipeTemplateId);
  await recipes.createTemplate({
    id: template_id,
    name: uniqueName("Bowl"),
    type: "main",
    parts: [{ id: newId(RecipeTemplatePartId), name: "Test Part", min_count: 1, max_count: 1, rows: [{ food_id: category, amount_each: 50 }], instructions: null }],
  });
  await page.goto(`/recipes/templates/${template_id}`);
  await expect(card).toContainText(t("template_per", { times: "1" }));
  await expect(card.getByRole("definition").first()).toHaveText(`${format.formatRange(250, 300)} kcal`);

  await setTrackingThroughTheApi(false);
  await page.goto(`/recipes/${recipe_id}`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(card).toHaveCount(0);
});

test("sets targets and sees each day's marks and the week's figures against them (I1, F6)", async ({ page, locale }, testInfo) => {
  const language = languageOf(locale);
  const nt = nutritionMessages(language);
  const t = plannerMessages(language);
  await setTrackingThroughTheApi(true);

  // 500 g is 2000 kcal, 100 g protein and 250 g carbs; the label has no fat.
  const food = newId(FoodId);
  const name = uniqueName("Muesli");
  await catalog.createFood({ kind: "product", id: food, name, measure: "g", package_size: 500 });
  const values = [
    { code: "energy_kcal" as const, per_100: 400, source: "label" as const },
    { code: "protein" as const, per_100: 20, source: "label" as const },
    { code: "carbohydrate" as const, per_100: 50, source: "label" as const },
  ];
  await nutrition.setFoodValues({ food_id: food, values, expected_updated_at: null });
  // A week to come of each project's own: a day gone by isn't worked out, and the projects share one plan.
  const ahead = ["en", "nl", "en-XA", "en-XB", "phone"].indexOf(testInfo.project.name.replace("nutrition-", "")) + 1;
  const [{ start }, { slots }, people] = await Promise.all([planner.getWeek({}), planner.getSlots(), identity.listPeople({})]);
  const [person, slot] = [people[0], slots[0]];
  if (person === undefined || slot === undefined) {
    throw new Error("no person or slot");
  }
  await planner.addEntry({
    id: newId(PlanEntryId),
    date: addDays(start, 7 * ahead),
    slot_id: slot.id,
    what: { kind: "food", food_id: food },
    portions: [{ person_id: person.id, grams: 500, origin: "manual" }],
  });

  await page.goto("/settings?tab=personal");
  const card = page.getByRole("form", { name: nt("nutrition_title") });
  const targets = [["energy_kcal", "2000"], ["protein", "100"], ["carbohydrate", "200"], ["fat", "70"]] as const;
  for (const [code, amount] of targets) {
    await card.getByRole("textbox", { name: nt(`target_${code}`) }).fill(amount);
  }
  await expect(card.getByRole("table")).toContainText("2");
  // An earlier project saved the same targets; then there is nothing new to keep.
  await card.getByRole("button", { name: nt("save") }).click();
  await expect(card.getByText(nt("saved"))).toBeVisible();

  await page.goto("/plan");
  for (let week = 0; week < ahead; week += 1) {
    await page.getByRole("button", { name: t("next_week") }).click();
  }
  const row = page.getByRole("group", { name: t("nutrition_row"), exact: true });
  const mark = (nutrient: "energy_kcal" | "protein" | "carbohydrate" | "fat", level: string) => t("mark_label", { nutrient: t(`nutrient_${nutrient}`), level });
  const marks = [mark("energy_kcal", "on"), mark("protein", "on"), mark("fat", "none"), mark("carbohydrate", "off_over")];
  await expect(row.getByRole("img")).toHaveCount(4);
  for (const [index, label] of marks.entries()) {
    await expect(row.getByRole("img").nth(index)).toHaveAccessibleName(label);
    expect(label).not.toMatch(/\d/u);
  }
  await expect(row).toContainText(t("data_missing", { name: `${name} - 500 g` }));
  // A day shows marks and no numbers: the only digits are in the name of the food it lacks data for.
  const lines = (await row.getByRole("group").first().innerText()).split("\n");
  expect(lines.filter((line) => !line.includes(name)).join(" ")).not.toMatch(/\d/u);

  const title = t("week_person", { name: person.display_name });
  if (testInfo.project.name.endsWith("phone")) {
    await page.getByRole("button", { name: new RegExp(title, "u") }).click();
  } else {
    await page.getByRole("button", { name: t("see_breakdown_of", { title }) }).click();
  }
  const breakdown = page.getByRole("dialog");
  await expect(breakdown).toContainText(t("per_day_title"));
  await expect(breakdown).toContainText(t("exact_plates"));
  // F7: the muesli's label has no salt, so that limit isn't checked, and says which food is why.
  const grams = (amount: number) => new Intl.NumberFormat(locale, { style: "unit", unit: "gram" }).format(amount);
  await expect(breakdown).toContainText(t("flags_title"));
  const salt = breakdown.getByRole("listitem").filter({ hasText: t("flag_limit_salt", { limit: grams(5) }) });
  await expect(salt).toContainText(t("flag_not_checked"));
  await expect(salt).toContainText(name);
});

test("sizes dinners to the day's targets, and fits the others around a typed one (F3, F4)", async ({ page, locale }, testInfo) => {
  const language = languageOf(locale);
  const t = plannerMessages(language);
  await setTrackingThroughTheApi(true);

  // 1000 g of it meets every target the test before this one saved.
  const food = newId(FoodId);
  await catalog.createFood({ kind: "product", id: food, name: uniqueName("Balanced"), measure: "g", package_size: 500 });
  const values = [["energy_kcal", 200], ["protein", 10], ["carbohydrate", 20], ["fat", 7]] as const;
  await nutrition.setFoodValues({ food_id: food, values: values.map(([code, per_100]) => ({ code, per_100, source: "label" as const })), expected_updated_at: null });
  const name = uniqueName("Stew");
  const step = newId(RecipeStepId);
  const recipe = newId(RecipeId);
  await recipes.createRecipe({ id: recipe, output_food_id: newId(FoodId), name, type: "main", no_cooking: true, steps: [{ id: step, text: "Mix." }], ingredients: [{ id: newId(RecipeIngredientId), step_id: step, food_id: food, amount: 100, optional: false, note: null }] });
  // Another day of the project's own week than the test before this one planned on.
  const ahead = ["en", "nl", "en-XA", "en-XB", "phone"].indexOf(testInfo.project.name.replace("nutrition-", "")) + 1;
  const [{ start }, { slots }, people] = await Promise.all([planner.getWeek({}), planner.getSlots(), identity.listPeople({})]);
  const [person, lunch, dinner] = [people[0], slots[1], slots[2]];
  if (person === undefined || lunch === undefined || dinner === undefined) {
    throw new Error("no person or slots");
  }
  const date = addDays(start, 7 * ahead + 2);

  await page.goto(`/plan?date=${date}&add=${recipe}`);
  const panel = page.getByRole("dialog");
  const box = panel.getByRole("textbox", { name: t("grams_for", { name: person.display_name }) });
  await panel.getByLabel(new RegExp(`^${t("day_label")}`)).fill(date);
  await panel.getByLabel(new RegExp(`^${t("slot_label")}`)).selectOption(dinner.id);
  await expect(box).toHaveValue("1000");
  await expect(panel.getByText(t("automatic"), { exact: true })).toBeVisible();
  await panel.getByRole("button", { name: new RegExp(name, "u") }).last().click();
  await expect(panel).toHaveCount(0);

  const meals = async () => (await planner.getWeek({ date })).meals.filter((meal) => meal.date === date).map((meal) => meal.portions[0]?.grams);
  expect(await meals()).toEqual([1000]);

  // A second meal that day, and the two share it.
  await planner.addEntry({ id: newId(PlanEntryId), date, slot_id: lunch.id, what: { kind: "cook", recipe_id: recipe }, portions: [{ person_id: person.id, grams: 1, origin: "auto" }] });
  expect(await meals()).toEqual([500, 500]);

  // Typing one locks it, and the other makes up the rest.
  await page.goto(`/plan?date=${date}`);
  const cards = page.locator("[data-slot=meal]").filter({ hasText: name });
  if (testInfo.project.name.endsWith("phone")) {
    await page.getByRole("button", { name: new RegExp(`^${new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`))}`, "u") }).click();
  }
  await cards.first().click();
  await expect(box).toHaveValue("500");
  await box.fill("700");
  await expect(panel.getByText(t("set_by_you"))).toBeVisible();
  await panel.getByRole("button", { name: t("save"), exact: true }).click();
  await expect(panel).toHaveCount(0);
  expect(await meals()).toEqual([700, 300]);
  await setTrackingThroughTheApi(false);
});

test("spreads the day over the meals, and skipping dinner leaves the other portions as they are (F2a, F3a)", async ({ page, locale }, testInfo) => {
  const language = languageOf(locale);
  const t = plannerMessages(language);
  const phone = testInfo.project.name.endsWith("phone");
  await setTrackingThroughTheApi(true);

  // 1000 g of it meets every target the tests before this one saved.
  const food = newId(FoodId);
  await catalog.createFood({ kind: "product", id: food, name: uniqueName("Spread"), measure: "g", package_size: 500 });
  const values = [["energy_kcal", 200], ["protein", 10], ["carbohydrate", 20], ["fat", 7]] as const;
  await nutrition.setFoodValues({ food_id: food, values: values.map(([code, per_100]) => ({ code, per_100, source: "label" as const })), expected_updated_at: null });
  const step = newId(RecipeStepId);
  const recipe = newId(RecipeId);
  await recipes.createRecipe({ id: recipe, output_food_id: newId(FoodId), name: uniqueName("Hotpot"), type: "main", no_cooking: true, steps: [{ id: step, text: "Mix." }], ingredients: [{ id: newId(RecipeIngredientId), step_id: step, food_id: food, amount: 100, optional: false, note: null }] });

  await page.goto("/settings?tab=personal");
  const card = page.getByRole("form", { name: t("shares_title") });
  for (const [index, percent] of ["30", "30", "30", "10"].entries()) {
    await card.getByRole("textbox").nth(index).fill(percent);
  }
  await card.getByRole("button", { name: t("save"), exact: true }).click();
  await expect(card.getByText(t("saved"), { exact: true })).toBeVisible();

  // A day of the project's own week that the tests before this one haven't planned on.
  const ahead = ["en", "nl", "en-XA", "en-XB", "phone"].indexOf(testInfo.project.name.replace("nutrition-", "")) + 1;
  const [{ start }, { slots }, people] = await Promise.all([planner.getWeek({}), planner.getSlots(), identity.listPeople({})]);
  const [person, dinner] = [people[0], slots[2]];
  if (person === undefined || dinner === undefined) {
    throw new Error("no person or slot");
  }
  const date = addDays(start, 7 * ahead + 4);
  const entries = slots.map((slot) => ({ id: newId(PlanEntryId), slot }));
  for (const { id, slot } of entries) {
    await planner.addEntry({ id, date, slot_id: slot.id, what: { kind: "cook", recipe_id: recipe }, portions: [{ person_id: person.id, grams: 1, origin: "auto" }] });
  }
  /** The grams of the day, in the order of the slots; 0 for a slot with no meal. */
  const meals = async () => {
    const week = await planner.getWeek({ date });
    return slots.map((slot) => week.meals.find((meal) => meal.date === date && meal.slot_id === slot.id)?.portions[0]?.grams ?? 0);
  };
  expect(await meals()).toEqual([300, 300, 300, 100]);

  // Dinner left empty, the other meals grow; skipped, they are as they were.
  await planner.removeEntry({ id: entries[2]?.id ?? newId(PlanEntryId) });
  expect(await meals()).toEqual([430, 430, 0, 140]);

  await page.goto(`/plan?date=${date}`);
  if (phone) {
    await page.getByRole("button", { name: new RegExp(`^${new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`))}`, "u") }).click();
  }
  // A phone shows one day, so its cell is the only one of the slot; a wide screen shows the fifth day of the week.
  const cell = page.locator(`[role=group][aria-label$=", ${dinner.name}"]`).filter({ visible: true }).nth(phone ? 0 : 4);
  await cell.getByRole("button").click();
  const panel = page.getByRole("dialog");
  await panel.getByRole("tab", { name: t("skip"), exact: true }).click();
  await expect(panel.getByRole("checkbox", { name: person.display_name })).toBeChecked();
  await panel.locator("button[type=submit]").click();
  await expect(panel).toHaveCount(0);
  await expect(cell.getByRole("button", { name: t("skipped"), exact: true })).toBeVisible();
  expect(await meals()).toEqual([300, 300, 0, 100]);
  // Marked against what is left of the targets.
  const day = (await planner.getWeekNutrition({ date })).days.find((each) => each.date === date);
  expect(Object.values(day?.marks ?? {}).map((mark) => mark.status)).toEqual(["on", "on", "on", "on"]);

  await cell.getByRole("button", { name: t("skipped"), exact: true }).click();
  await panel.getByRole("button", { name: t("undo_skip_of", { name: person.display_name }) }).click();
  await expect(cell.getByRole("button", { name: t("skipped"), exact: true })).toHaveCount(0);
  expect(await meals()).toEqual([430, 430, 0, 140]);

  const { updated_at } = await planner.getSlotShares();
  await planner.setSlotShares({ shares: [], expected_updated_at: updated_at });
  await setTrackingThroughTheApi(false);
});

test("has a Vegetable category that can be renamed but not deleted (B20)", async ({ page, locale }) => {
  const t = catalogMessages(languageOf(locale));
  const vegetable = (await catalog.listFoods()).find((view) => view.food.special === "vegetable");
  if (vegetable === undefined) {
    throw new Error("the household has no Vegetable category");
  }
  await page.goto(`/foods/${vegetable.food.id}`);
  await expect(page.getByText(t("special_vegetable"))).toBeVisible();
  await expect(page.getByRole("button", { name: t("save_edit") })).toBeVisible();
  await expect(page.getByRole("button", { name: t("delete_food") })).toHaveCount(0);
});
