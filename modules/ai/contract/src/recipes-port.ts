// What the ai module needs from recipes: reading lines as pasting would, which finds a food by its name. It writes
// nothing.
import type { Recipes } from "@gramstock/recipes-contract/api";

export type RecipesForAi = Pick<Recipes, "readPasted">;
