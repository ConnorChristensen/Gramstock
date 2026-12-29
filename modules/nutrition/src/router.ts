// The nutrition HTTP API: the contract's routes (`nutritionContract`) implemented over a `Nutrition`. The host mounts
// the result under `/nutrition`; each call carries the request context. A refusal (`NutritionFailure`) becomes the
// contract's named error with its `NutritionError` as data; anything else is a bug and passes through as a 500.
import { implement, ORPCError } from "@orpc/server";
import type { Nutrition } from "@gramstock/nutrition-contract/api";
import { NutritionFailure } from "@gramstock/nutrition-contract/errors";
import type { NutritionError } from "@gramstock/nutrition-contract/errors";
import { nutritionContract, nutritionRefusals, refusalNameOf } from "@gramstock/nutrition-contract/routes";
import { foodValuesToWire } from "@gramstock/nutrition-contract/wire";
import { invalidInputOf } from "@gramstock/shared/invalid-input";
import type { RequestContext } from "@gramstock/shared/request-context";

export interface NutritionCallContext {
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
        const data: NutritionError = { code: "invalid_input", ...invalid };
        throw new ORPCError("BAD_REQUEST", { status: nutritionRefusals.BAD_REQUEST.status, data, defined: true, cause: error });
      }
    }
    throw error;
  }
}

export function createNutritionRouter(nutrition: Nutrition) {
  const os = implement(nutritionContract)
    .$context<NutritionCallContext>()
    .use(async ({ next }) => {
      try {
        return await next();
      } catch (error) {
        if (error instanceof NutritionFailure) {
          const name = refusalNameOf(error.error);
          throw new ORPCError(name, { status: nutritionRefusals[name].status, data: error.error, defined: true, cause: error });
        }
        throw error;
      }
    });

  return os.router({
    getSettings: os.getSettings.handler(({ context }) => nutrition.getSettings(context.request)),
    updateSettings: os.updateSettings.handler(({ input, context }) => nutrition.updateSettings(context.request, input)),
    listTracking: os.listTracking.handler(({ context }) => nutrition.listTracking(context.request)),
    getTargets: os.getTargets.handler(({ input, context }) => nutrition.getTargets(context.request, input)),
    setTargets: os.setTargets.handler(({ input, context }) => nutrition.setTargets(context.request, input)),
    getFoodValues: os.getFoodValues.handler(async ({ input, context }) => foodValuesToWire(await nutrition.getFoodValues(context.request, input))),
    setFoodValues: os.setFoodValues.handler(async ({ input, context }) => foodValuesToWire(await nutrition.setFoodValues(context.request, input))),
    getFoodNutrition: os.getFoodNutrition.handler(({ input, context }) => nutrition.getFoodNutrition(context.request, input)),
    getRecipeNutrition: os.getRecipeNutrition.handler(({ input, context }) => nutrition.getRecipeNutrition(context.request, input)),
    getTemplateNutrition: os.getTemplateNutrition.handler(({ input, context }) => nutrition.getTemplateNutrition(context.request, input)),
    getFoodGroup: os.getFoodGroup.handler(({ input, context }) => nutrition.getFoodGroup(context.request, input)),
    setFoodGroup: os.setFoodGroup.handler(({ input, context }) => nutrition.setFoodGroup(context.request, input)),
    clearFoodGroup: os.clearFoodGroup.handler(({ input, context }) => nutrition.clearFoodGroup(context.request, input)),
    listGaps: os.listGaps.handler(({ context }) => nutrition.listGaps(context.request)),
    listEvents: os.listEvents.handler(({ input, context }) => nutrition.listEvents(context.request, input)),
  });
}
