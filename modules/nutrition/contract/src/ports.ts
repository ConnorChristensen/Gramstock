// What nutrition asks of other modules, and nothing more (ERD section 4: it needs catalog and identity, and can use stock). The host wires
// the real ones; nutrition never imports their code.
import type { Catalog } from "@gramstock/catalog-contract/api";
import type { Identity } from "@gramstock/identity-contract/api";
import type { Recipes } from "@gramstock/recipes-contract/api";
import type { Stock } from "@gramstock/stock-contract/api";

export type CatalogForNutrition = Pick<Catalog, "getFoods" | "listFoods" | "descendants" | "densities" | "ancestors" | "inheritanceChoices" | "externalRefs">;
export type IdentityForNutrition = Pick<Identity, "listPeople" | "getHousehold">;
/** Optional: without it a category's range covers every product inside it (B5a). */
export type StockForNutrition = Pick<Stock, "inStockProducts">;
/** Optional: without it there are no recipes to value, and a dish has no figures (E4). */
export type RecipesForNutrition = Pick<Recipes, "getRecipe" | "recipeOfFood" | "getTemplate" | "checkTemplateStock">;
