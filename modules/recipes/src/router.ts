// The recipes HTTP API: the contract's routes (`recipesContract`) implemented over a `Recipes`, and the host's
// cook workflows. The host mounts
// the result under `/recipes`; each call carries the request context. A refusal (`RecipesFailure`) becomes the
// contract's named error with its `RecipesError` as data; anything else is a bug and passes through as a 500.
import { implement, ORPCError } from "@orpc/server";
import type { Recipes } from "@gramstock/recipes-contract/api";
import type { CookWorkflows } from "@gramstock/recipes-contract/cook-workflows";
import type { RecipesError } from "@gramstock/recipes-contract/errors";
import { RecipesFailure } from "@gramstock/recipes-contract/errors";
import { recipesContract, recipesRefusals, refusalNameOf } from "@gramstock/recipes-contract/routes";
import { cookPlanToWire, cookToWire, mealPlanToWire, recipeToWire, recipeViewToWire, scaledToWire, stockCheckToWire, summaryToWire, templateStockToWire } from "@gramstock/recipes-contract/wire";
import { invalidInputOf } from "@gramstock/shared/invalid-input";
import type { RequestContext } from "@gramstock/shared/request-context";

export interface RecipesCallContext {
  readonly request: RequestContext;
}

/** For the handler that serves the router: an input the schema refused becomes the module's `invalid_input` refusal. */
export async function refuseInvalidInput<Result>(options: { next: () => Promise<Result> }): Promise<Result> {
  try {
    return await options.next();
  } catch (error) {
    if (error instanceof ORPCError && error.code === "BAD_REQUEST" && !error.defined) {
      const invalid = invalidInputOf(error.cause);
      if (invalid !== null) {
        const data: RecipesError = { code: "invalid_input", ...invalid };
        throw new ORPCError("BAD_REQUEST", { status: recipesRefusals.BAD_REQUEST.status, data, defined: true, cause: error });
      }
    }
    throw error;
  }
}

export function createRecipesRouter(recipes: Recipes, workflows: CookWorkflows) {
  const os = implement(recipesContract)
    .$context<RecipesCallContext>()
    .use(async ({ next }) => {
      try {
        return await next();
      } catch (error) {
        if (error instanceof RecipesFailure) {
          const name = refusalNameOf(error.error);
          throw new ORPCError(name, { status: recipesRefusals[name].status, data: error.error, defined: true, cause: error });
        }
        throw error;
      }
    });

  return os.router({
    createRecipe: os.createRecipe.handler(async ({ input, context }) => recipeViewToWire(await recipes.createRecipe(context.request, input))),
    readPasted: os.readPasted.handler(({ input, context }) => recipes.readPasted(context.request, input)),
    importRecipe: os.importRecipe.handler(async ({ input, context }) => recipeViewToWire(await recipes.importRecipe(context.request, input))),
    updateRecipe: os.updateRecipe.handler(async ({ input, context }) => recipeViewToWire(await recipes.updateRecipe(context.request, input))),
    convertRecipe: os.convertRecipe.handler(async ({ input, context }) => recipeViewToWire(await recipes.convertRecipe(context.request, input))),
    archiveRecipe: os.archiveRecipe.handler(async ({ input, context }) => recipeViewToWire(await recipes.archiveRecipe(context.request, input))),
    getRecipe: os.getRecipe.handler(async ({ input, context }) => recipeViewToWire(await recipes.getRecipe(context.request, input))),
    listRecipes: os.listRecipes.handler(async ({ context }) => (await recipes.listRecipes(context.request)).map(summaryToWire)),
    scaleRecipe: os.scaleRecipe.handler(async ({ input, context }) => scaledToWire(await recipes.scaleRecipe(context.request, input))),
    getCook: os.getCook.handler(async ({ input, context }) => cookToWire(await recipes.getCook(context.request, input))),
    cookableNow: os.cookableNow.handler(({ context }) => recipes.cookableNow(context.request)),
    checkStock: os.checkStock.handler(async ({ input, context }) => {
      const check = await recipes.checkStock(context.request, input);
      return check === null ? null : stockCheckToWire(check);
    }),
    checkMeals: os.checkMeals.handler(({ input, context }) => recipes.checkMeals(context.request, input)),
    recipeOfFood: os.recipeOfFood.handler(async ({ input, context }) => {
      const recipe = await recipes.recipeOfFood(context.request, input);
      return recipe === null ? null : recipeToWire(recipe);
    }),
    // A template's amounts are plain numbers in the module too, so its view needs no conversion.
    createTemplate: os.createTemplate.handler(({ input, context }) => recipes.createTemplate(context.request, input)),
    updateTemplate: os.updateTemplate.handler(({ input, context }) => recipes.updateTemplate(context.request, input)),
    archiveTemplate: os.archiveTemplate.handler(({ input, context }) => recipes.archiveTemplate(context.request, input)),
    getTemplate: os.getTemplate.handler(({ input, context }) => recipes.getTemplate(context.request, input)),
    listTemplates: os.listTemplates.handler(({ context }) => recipes.listTemplates(context.request)),
    checkTemplateStock: os.checkTemplateStock.handler(async ({ input, context }) => {
      const found = await recipes.checkTemplateStock(context.request, input);
      return found === null ? null : templateStockToWire(found);
    }),
    templateMeal: os.templateMeal.handler(({ input, context }) => recipes.templateMeal(context.request, input)),
    planCook: os.planCook.handler(async ({ input, context }) => cookPlanToWire(await recipes.planCook(context.request, input))),
    planMeal: os.planMeal.handler(async ({ input, context }) => mealPlanToWire(await recipes.planMeal(context.request, input))),
    logMeal: os.logMeal.handler(async ({ input, context }) => cookToWire(await workflows.logMeal(context.request, input))),
    cookRecipe: os.cookRecipe.handler(async ({ input, context }) => cookToWire(await workflows.cook(context.request, input))),
    checkUndo: os.checkUndo.handler(({ input, context }) => recipes.checkUndo(context.request, input)),
    undoCook: os.undoCook.handler(async ({ input, context }) => cookToWire(await workflows.undo(context.request, input))),
    listEvents: os.listEvents.handler(({ input, context }) => recipes.listEvents(context.request, input)),
  });
}
