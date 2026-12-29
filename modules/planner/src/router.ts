// The planner HTTP API: the contract's routes (`plannerContract`) implemented over an `Planner`. The host mounts
// the result under `/planner`; each call carries the request context. A refusal (`PlannerFailure`) becomes the
// contract's named error with its `PlannerError` as data; anything else is a bug and passes through as a 500.
import { implement, ORPCError } from "@orpc/server";
import type { Planner } from "@gramstock/planner-contract/api";
import type { PlannerError } from "@gramstock/planner-contract/errors";
import type { MealWorkflows } from "@gramstock/planner-contract/meal-workflows";
import { PlannerFailure } from "@gramstock/planner-contract/errors";
import { plannerContract, plannerRefusals, refusalNameOf } from "@gramstock/planner-contract/routes";
import { filledTemplateToWire } from "@gramstock/recipes-contract/wire";
import { invalidInputOf } from "@gramstock/shared/invalid-input";
import type { RequestContext } from "@gramstock/shared/request-context";
import { batchToWire, portionPreviewToWire, usualPortionToWire, weekNutritionToWire, weekToWire } from "@gramstock/planner-contract/wire";

export interface PlannerCallContext {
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
        const data: PlannerError = { code: "invalid_input", ...invalid };
        throw new ORPCError("BAD_REQUEST", { status: plannerRefusals.BAD_REQUEST.status, data, defined: true, cause: error });
      }
    }
    throw error;
  }
}

export function createPlannerRouter(planner: Planner, workflows: MealWorkflows) {
  const os = implement(plannerContract)
    .$context<PlannerCallContext>()
    .use(async ({ next }) => {
      try {
        return await next();
      } catch (error) {
        if (error instanceof PlannerFailure) {
          const name = refusalNameOf(error.error);
          throw new ORPCError(name, { status: plannerRefusals[name].status, data: error.error, defined: true, cause: error });
        }
        throw error;
      }
    });

  return os.router({
    getSlots: os.getSlots.handler(({ context }) => planner.getSlots(context.request)),
    updateSlots: os.updateSlots.handler(({ input, context }) => planner.updateSlots(context.request, input)),
    getSlotShares: os.getSlotShares.handler(({ context }) => planner.getSlotShares(context.request)),
    setSlotShares: os.setSlotShares.handler(({ input, context }) => planner.setSlotShares(context.request, input)),
    skipMeal: os.skipMeal.handler(({ input, context }) => workflows.skipMeal(context.request, input)),
    undoSkip: os.undoSkip.handler(({ input, context }) => workflows.undoSkip(context.request, input)),
    getSettings: os.getSettings.handler(({ context }) => planner.getSettings(context.request)),
    updateSettings: os.updateSettings.handler(({ input, context }) => planner.updateSettings(context.request, input)),
    listUsualPortions: os.listUsualPortions.handler(async ({ context }) => (await planner.listUsualPortions(context.request)).map(usualPortionToWire)),
    setUsualPortion: os.setUsualPortion.handler(async ({ input, context }) => usualPortionToWire(await planner.setUsualPortion(context.request, input))),
    getWeek: os.getWeek.handler(async ({ input, context }) => weekToWire(await planner.getWeek(context.request, input))),
    getWeekNutrition: os.getWeekNutrition.handler(async ({ input, context }) => weekNutritionToWire(await planner.getWeekNutrition(context.request, input))),
    listBatches: os.listBatches.handler(async ({ input, context }) => (await planner.listBatches(context.request, input)).map(batchToWire)),
    previewPortions: os.previewPortions.handler(async ({ input, context }) => portionPreviewToWire(await planner.previewPortions(context.request, input))),
    addEntry: os.addEntry.handler(({ input, context }) => planner.addEntry(context.request, input)),
    suggestBowl: os.suggestBowl.handler(async ({ input, context }) => filledTemplateToWire(await planner.suggestBowl(context.request, input))),
    addBowl: os.addBowl.handler(({ input, context }) => workflows.addBowl(context.request, input)),
    updateEntry: os.updateEntry.handler(({ input, context }) => planner.updateEntry(context.request, input)),
    removeEntry: os.removeEntry.handler(({ input, context }) => workflows.removeMeal(context.request, input)),
    addPastEntry: os.addPastEntry.handler(({ input, context }) => workflows.addPastMeal(context.request, input)),
    correctEntry: os.correctEntry.handler(({ input, context }) => workflows.correctMeal(context.request, input)),
    removePastEntry: os.removePastEntry.handler(({ input, context }) => workflows.removePastMeal(context.request, input)),
    planEat: os.planEat.handler(({ input, context }) => workflows.planEat(context.request, input)),
    eat: os.eat.handler(({ input, context }) => workflows.eat(context.request, input)),
    checkUndoEat: os.checkUndoEat.handler(({ input, context }) => workflows.checkUndoEat(context.request, input)),
    undoEat: os.undoEat.handler(({ input, context }) => workflows.undoEat(context.request, input)),
    listEvents: os.listEvents.handler(({ input, context }) => planner.listEvents(context.request, input)),
  });
}
