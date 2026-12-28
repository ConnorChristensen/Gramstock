// What the planner asks of other modules, and nothing more (ERD section 4: it needs catalog and identity, and can
// use recipes, which in turn uses stock). The host wires the real ones; the planner never imports their code.
import type { Catalog } from "@gramstock/catalog-contract/api";
import type { Identity } from "@gramstock/identity-contract/api";
import type { Nutrition } from "@gramstock/nutrition-contract/api";
import type { Recipes } from "@gramstock/recipes-contract/api";

export type CatalogForPlanner = Pick<Catalog, "getFoods">;
export type IdentityForPlanner = Pick<Identity, "listPeople">;
export type RecipesForPlanner = Pick<Recipes, "getRecipe" | "checkMeals" | "getCook" | "fillTemplate" | "prepareBowl">;
/** Optional: without it the plan has no nutrition (A4, F6). */
export type NutritionForPlanner = Pick<Nutrition, "listTracking" | "totals" | "autoPortions">;
