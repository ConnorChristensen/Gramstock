// What the tests share: seeding foods and packages through the host's API (the screens are what is under test, not set-up), and the
// screens' own messages for the language of the run, so the same test reads English, Dutch and the pseudo-locales.
import type { ContractRouterClient } from "@orpc/contract";
import { createORPCClient } from "@orpc/client";
import { OpenAPILink } from "@orpc/openapi-client/fetch";
import { catalogContract } from "@gramstock/catalog-contract/routes";
import { catalogMessages } from "@gramstock/catalog-ui/messages";
import { identityContract } from "@gramstock/identity-contract/routes";
import { identityMessages } from "@gramstock/identity-ui/messages";
import { plannerContract } from "@gramstock/planner-contract/routes";
import { plannerMessages } from "@gramstock/planner-ui/messages";
import { recipesContract } from "@gramstock/recipes-contract/routes";
import { recipesMessages } from "@gramstock/recipes-ui/messages";
import { LocalDate } from "@gramstock/shared/dates";
import { FoodId, newId, PackageId, PersonId, PlanEntryId, RecipeId, RecipeIngredientId, RecipeStepId, RecipeTemplateId, RecipeTemplatePartId } from "@gramstock/shared/ids";
import { shoppingMessages } from "@gramstock/shopping-ui/messages";
import { stockContract } from "@gramstock/stock-contract/routes";
import { stockMessages } from "@gramstock/stock-ui/messages";
import { todayMessages } from "@gramstock/today-ui/messages";
import { HOST_URL } from "../playwright.config.ts";

const catalog: ContractRouterClient<typeof catalogContract> = createORPCClient(new OpenAPILink(catalogContract, { url: `${HOST_URL}/catalog` }));
const stock: ContractRouterClient<typeof stockContract> = createORPCClient(new OpenAPILink(stockContract, { url: `${HOST_URL}/stock` }));

const recipes: ContractRouterClient<typeof recipesContract> = createORPCClient(new OpenAPILink(recipesContract, { url: `${HOST_URL}/recipes` }));

const planner: ContractRouterClient<typeof plannerContract> = createORPCClient(new OpenAPILink(plannerContract, { url: `${HOST_URL}/planner` }));

export { catalogMessages, identityMessages, plannerMessages, recipesMessages, shoppingMessages, stockMessages, todayMessages };

/** "Thursday 24", as the screens name a day: the weekday before the number in every language. */
export function dayName(date: string, language: string): string {
  const at = new Date(`${date}T00:00:00Z`);
  const part = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(language, { ...options, timeZone: "UTC" }).format(at);
  return `${part({ weekday: "long" })} ${part({ day: "numeric" })}`;
}

/** The household's today, as the plan has it. */
export async function planToday(): Promise<string> {
  return (await planner.getWeek({})).today;
}

const identity: ContractRouterClient<typeof identityContract> = createORPCClient(new OpenAPILink(identityContract, { url: `${HOST_URL}/identity` }));

/** A recipe at lunch today and its leftovers at dinner, both for the first person of the household, whose name it returns. */
export async function planLeftoverMeals(recipe: RecipeId, grams: { now: number; later: number; extra: number }): Promise<string> {
  const [first] = await identity.listPeople({});
  const { slots } = await planner.getSlots();
  const today = await planToday();
  const [lunch, dinner] = [slots[1], slots[2]];
  if (first === undefined || lunch === undefined || dinner === undefined) {
    throw new Error("the household has a person and four meal slots");
  }
  const portion = (amount: number) => [{ person_id: first.id, grams: amount, origin: "manual" as const }];
  const id = newId(PlanEntryId);
  await planner.addEntry({ id, date: LocalDate.parse(today), slot_id: lunch.id, what: { kind: "cook", recipe_id: recipe, extra_g: grams.extra }, portions: portion(grams.now) });
  const dish_id = (await planner.getWeek({})).meals.find((meal) => meal.id === id)?.dish_id;
  if (dish_id === undefined || dish_id === null) {
    throw new Error("the planned meal has a dish");
  }
  await planner.addEntry({ id: newId(PlanEntryId), date: LocalDate.parse(today), slot_id: dinner.id, what: { kind: "from_batch", batch_dish_id: dish_id }, portions: portion(grams.later) });
  return first.display_name;
}

/** A name no other test uses, so a test finds its own food in a list that every test adds to. */
export function uniqueName(what: string): string {
  return `Test ${what} ${Math.random().toString(36).slice(2, 8)}`;
}

/** A household-local date `days` from today, as the screens' API writes it. The host uses this machine's time zone. */
export function dateIn(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return new Intl.DateTimeFormat("sv-SE").format(date);
}

/** A product of 1000 g or ml with a date that means "best before", ready to take packages. */
export async function seedProduct(name: string, measure: "g" | "ml" = "ml"): Promise<FoodId> {
  const id = newId(FoodId);
  await catalog.createFood({ kind: "product", id, name, measure, package_size: 1000 });
  return id;
}

export async function seedCategory(name: string, members: readonly FoodId[]): Promise<FoodId> {
  const id = newId(FoodId);
  await catalog.createFood({ kind: "category", id, name, measure: "ml" });
  for (const member of members) {
    await catalog.addMembership({ category_id: id, member_id: member });
  }
  return id;
}

export async function seedPackage(product: FoodId, date: string): Promise<void> {
  await stock.addPackages({ ids: [newId(PackageId)], product_id: product, date });
}

/** A recipe of two steps, the first putting in 200 of a food. */
export async function seedRecipe(name: string, food: FoodId): Promise<RecipeId> {
  const id = newId(RecipeId);
  const first = newId(RecipeStepId);
  await recipes.createRecipe({
    id,
    output_food_id: newId(FoodId),
    name,
    type: "main",
    steps: [
      { id: first, text: "Chop." },
      { id: newId(RecipeStepId), text: "Simmer." },
    ],
    ingredients: [{ id: newId(RecipeIngredientId), step_id: first, food_id: food, amount: 200 }],
  });
  return id;
}

/** A group of these foods, one of them in a bowl. Without a name of its own it takes its first food's. */
async function groupOf(foods: readonly FoodId[], amount_each: number, name?: string) {
  const views = await catalog.getFoods({ ids: foods.slice(0, 1) });
  return { id: newId(RecipeTemplatePartId), name: name ?? views[0]?.food.name ?? "", min_count: 1, max_count: 1, rows: foods.map((food_id) => ({ food_id, amount_each })) };
}

/** A template of one group per food, 80 g or ml of each for one person. */
export async function seedTemplate(name: string, foods: readonly FoodId[]): Promise<void> {
  await recipes.createTemplate({ id: newId(RecipeTemplateId), name, type: "main", parts: await Promise.all(foods.map((food) => groupOf([food], 80))) });
}

/** A template with rice, 90 g each, and a "Protein" of one of these foods, 100 g each. */
export async function seedBowlTemplate(name: string, rice: FoodId, proteins: readonly FoodId[]): Promise<void> {
  await recipes.createTemplate({ id: newId(RecipeTemplateId), name, type: "main", parts: [await groupOf([rice], 90), await groupOf(proteins, 100, "Protein")] });
}

/** Someone without a login in the household, and how to remove them again. */
export async function seedPerson(name: string): Promise<() => Promise<void>> {
  const person = await identity.addPerson({ id: newId(PersonId), display_name: name });
  return async () => {
    await identity.archivePerson({ id: person.id });
  };
}

/** The dish of the planned meal of this name. */
export async function dishOfMeal(name: string): Promise<FoodId> {
  const recipe = (await planner.getWeek({})).meals.find((meal) => meal.label.name === name)?.recipe_id;
  if (recipe === undefined || recipe === null) {
    throw new Error("the planned meal has a recipe");
  }
  return (await recipes.getRecipe({ id: recipe })).recipe.output_food_id;
}

/** Whether the food list has a food of this name. */
export async function isListed(name: string): Promise<boolean> {
  return (await catalog.listFoods()).some((view) => view.food.name.startsWith(name));
}

/** Lets a dish's leftovers be kept, in the freezer for 90 days. */
export async function setDishDates(dish: FoodId): Promise<void> {
  const { updated_at } = await stock.effectiveShelfLife({ food_id: dish });
  await stock.setFoodShelfLife({ food_id: dish, expected_updated_at: updated_at, pick: { kind: "own", values: { date_type: "best_before", frozen: { amount: 90, unit: "day" } } } });
}

/** Gives a recipe's dish a date that means "best before", so its leftovers can be kept, and returns the dish. */
export async function shelfLifeOfDish(recipe: RecipeId): Promise<FoodId> {
  const dish = (await recipes.getRecipe({ id: recipe })).recipe.output_food_id;
  await setDishDates(dish);
  return dish;
}

/** What a product's packages on the shelf hold. */
export async function packagesOf(product: FoodId): Promise<{ remaining: number; frozen: boolean }[]> {
  const packages = await stock.listPackages({ product_id: product });
  return packages.map(({ remaining, frozen }) => ({ remaining, frozen }));
}

/** A barcode no other test uses (the catalog keeps each barcode once), 13 digits like an EAN. */
export function uniqueBarcode(): string {
  return String(Math.floor(Math.random() * 9_000_000_000_000) + 1_000_000_000_000);
}

/** Gives a product a barcode, as scanning it would find it. */
export async function seedBarcode(product: FoodId, barcode: string): Promise<void> {
  await catalog.setBarcode({ barcode, product_id: product });
}

/** The row button of a food: its name may be followed by the package size and brand. */
export function rowDetails(t: ReturnType<typeof stockMessages>, name: string): RegExp {
  const parts = t("row_details", { name: "\n" }).split("\n").map((part) => part.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&"));
  return new RegExp(parts.join(`${name}( - .*)?`), "u");
}
