// What the tests share: seeding foods and packages through the host's API (the screens are what is under test, not set-up), and the
// screens' own messages for the language of the run, so the same test reads English, Dutch and the pseudo-locales.
import type { ContractRouterClient } from "@orpc/contract";
import { createORPCClient } from "@orpc/client";
import { OpenAPILink } from "@orpc/openapi-client/fetch";
import { catalogContract } from "@gramstock/catalog-contract/routes";
import { catalogMessages } from "@gramstock/catalog-ui/messages";
import { identityMessages } from "@gramstock/identity-ui/messages";
import { plannerContract } from "@gramstock/planner-contract/routes";
import { plannerMessages } from "@gramstock/planner-ui/messages";
import { recipesContract } from "@gramstock/recipes-contract/routes";
import { recipesMessages } from "@gramstock/recipes-ui/messages";
import { FoodId, newId, PackageId, RecipeId, RecipeIngredientId, RecipeStepId } from "@gramstock/shared/ids";
import { stockContract } from "@gramstock/stock-contract/routes";
import { stockMessages } from "@gramstock/stock-ui/messages";
import { HOST_URL } from "../playwright.config.ts";

const catalog: ContractRouterClient<typeof catalogContract> = createORPCClient(new OpenAPILink(catalogContract, { url: `${HOST_URL}/catalog` }));
const stock: ContractRouterClient<typeof stockContract> = createORPCClient(new OpenAPILink(stockContract, { url: `${HOST_URL}/stock` }));

const recipes: ContractRouterClient<typeof recipesContract> = createORPCClient(new OpenAPILink(recipesContract, { url: `${HOST_URL}/recipes` }));

const planner: ContractRouterClient<typeof plannerContract> = createORPCClient(new OpenAPILink(plannerContract, { url: `${HOST_URL}/planner` }));

export { catalogMessages, identityMessages, plannerMessages, recipesMessages, stockMessages };

/** The household's today, as the plan has it. */
export async function planToday(): Promise<string> {
  return (await planner.getWeek({})).today;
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
  await stock.setFoodShelfLife({ food_id: id, expected_updated_at: null, date_type: "best_before" });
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
    steps: [
      { id: first, text: "Chop." },
      { id: newId(RecipeStepId), text: "Simmer." },
    ],
    ingredients: [{ id: newId(RecipeIngredientId), step_id: first, food_id: food, amount: 200 }],
  });
  return id;
}

/** Gives a recipe's dish a date that means "best before", so its leftovers can be kept, and returns the dish. */
export async function shelfLifeOfDish(recipe: RecipeId): Promise<FoodId> {
  const dish = (await recipes.getRecipe({ id: recipe })).recipe.output_food_id;
  await stock.setFoodShelfLife({ food_id: dish, expected_updated_at: null, date_type: "best_before", frozen_days: 90 });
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
export async function seedBarcode(product: FoodId, barcode: string, packagesPerScan = 1): Promise<void> {
  await catalog.setBarcode({ barcode, product_id: product, packages_per_scan: packagesPerScan });
}

/** The row button of a food: its name may be followed by the package size and brand. */
export function rowDetails(t: ReturnType<typeof stockMessages>, name: string): RegExp {
  const parts = t("row_details", { name: "\n" }).split("\n").map((part) => part.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&"));
  return new RegExp(parts.join(`${name}( - .*)?`), "u");
}
