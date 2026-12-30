// Stock's HTTP API: the contract's routes (`stockContract`) implemented over a `Stock`. A missing route,
// or a wrong input or output type, is a compile error. The host mounts the result under `/stock`; each
// call carries the request context the host built after checking who is calling.
// A refusal (`StockFailure`) becomes the contract's named error with its `StockError` as data and the
// HTTP status of its kind; anything else is a bug and passes through as a 500.
import { implement, ORPCError } from "@orpc/server";
import type { Stock } from "@gramstock/stock-contract/api";
import { StockFailure } from "@gramstock/stock-contract/errors";
import type { StockError } from "@gramstock/stock-contract/errors";
import { refusalNameOf, stockContract, stockRefusals } from "@gramstock/stock-contract/routes";
import { availableToWire, deductionPlanToWire, expiryListToWire, movementToWire, packageToWire, recentScansToWire, shortfallToWire, stockOnToWire, belowMinimumToWire, keepStockedToWire } from "@gramstock/stock-contract/wire";
import { invalidInputOf } from "@gramstock/shared/invalid-input";
import type { RequestContext } from "@gramstock/shared/request-context";

/** What the host gives every call: who is asking (ERD section 12). */
export interface StockCallContext {
  readonly request: RequestContext;
}

/**
 * For the handler that serves the router (`clientInterceptors`): an input the contract's schema refused
 * becomes stock's own `invalid_input` refusal, with the field and the schema's code, instead of oRPC's
 * English "Input validation failed".
 */
export async function refuseInvalidInput<Result>(options: { next: () => Promise<Result> }): Promise<Result> {
  try {
    return await options.next();
  } catch (error) {
    if (error instanceof ORPCError && error.code === "BAD_REQUEST" && !error.defined) {
      const invalid = invalidInputOf(error.cause);
      if (invalid !== null) {
        const data: StockError = { code: "invalid_input", ...invalid };
        throw new ORPCError("BAD_REQUEST", { status: stockRefusals.BAD_REQUEST.status, data, defined: true, cause: error });
      }
    }
    throw error;
  }
}

export function createStockRouter(stock: Stock) {
  const os = implement(stockContract)
    .$context<StockCallContext>()
    .use(async ({ next }) => {
      try {
        return await next();
      } catch (error) {
        if (error instanceof StockFailure) {
          const name = refusalNameOf(error.error);
          throw new ORPCError(name, { status: stockRefusals[name].status, data: error.error, defined: true, cause: error });
        }
        throw error;
      }
    });

  return os.router({
    listShelfLives: os.listShelfLives.handler(({ context }) => stock.listShelfLives(context.request)),
    createShelfLife: os.createShelfLife.handler(({ input, context }) => stock.createShelfLife(context.request, input)),
    updateShelfLife: os.updateShelfLife.handler(({ input, context }) => stock.updateShelfLife(context.request, input)),
    deleteShelfLife: os.deleteShelfLife.handler(async ({ input, context }) => {
      await stock.deleteShelfLife(context.request, input);
      return null;
    }),
    setFoodShelfLife: os.setFoodShelfLife.handler(({ input, context }) => stock.setFoodShelfLife(context.request, input)),
    setLeftoversShelfLife: os.setLeftoversShelfLife.handler(async ({ input, context }) => {
      await stock.setLeftoversShelfLife(context.request, input);
      return null;
    }),
    mostPickedShelfLife: os.mostPickedShelfLife.handler(({ input, context }) => stock.mostPickedShelfLife(context.request, input)),
    effectiveShelfLife: os.effectiveShelfLife.handler(({ input, context }) => stock.effectiveShelfLife(context.request, input)),

    householdSettings: os.householdSettings.handler(({ context }) => stock.householdSettings(context.request)),
    updateHouseholdSettings: os.updateHouseholdSettings.handler(({ input, context }) => stock.updateHouseholdSettings(context.request, input)),
    setNotStocked: os.setNotStocked.handler(async ({ input, context }) => {
      await stock.setNotStocked(context.request, input);
      return null;
    }),

    keepStocked: os.keepStocked.handler(async ({ input, context }) => keepStockedToWire(await stock.keepStocked(context.request, input))),
    setKeepStocked: os.setKeepStocked.handler(async ({ input, context }) => keepStockedToWire(await stock.setKeepStocked(context.request, input))),
    belowMinimum: os.belowMinimum.handler(async ({ context }) => (await stock.belowMinimum(context.request)).map(belowMinimumToWire)),

    addPackages: os.addPackages.handler(async ({ input, context }) => (await stock.addPackages(context.request, input)).map(packageToWire)),
    scanIn: os.scanIn.handler(async ({ input, context }) => packageToWire(await stock.scanIn(context.request, input))),

    openPackage: os.openPackage.handler(async ({ input, context }) => packageToWire(await stock.openPackage(context.request, input))),
    freezePackage: os.freezePackage.handler(async ({ input, context }) => packageToWire(await stock.freezePackage(context.request, input))),
    thawPackage: os.thawPackage.handler(async ({ input, context }) => packageToWire(await stock.thawPackage(context.request, input))),
    setPackageAmount: os.setPackageAmount.handler(async ({ input, context }) => packageToWire(await stock.setPackageAmount(context.request, input))),
    setPackageDate: os.setPackageDate.handler(async ({ input, context }) => packageToWire(await stock.setPackageDate(context.request, input))),
    removePackage: os.removePackage.handler(async ({ input, context }) => packageToWire(await stock.removePackage(context.request, input))),
    scanOut: os.scanOut.handler(async ({ input, context }) => packageToWire(await stock.scanOut(context.request, input))),

    undoAdd: os.undoAdd.handler(async ({ input, context }) => packageToWire(await stock.undoAdd(context.request, input))),
    recordUnknownScan: os.recordUnknownScan.handler(async ({ input, context }) => {
      await stock.recordUnknownScan(context.request, input);
      return null;
    }),
    recentScans: os.recentScans.handler(async ({ context }) => recentScansToWire(await stock.recentScans(context.request))),

    listPackages: os.listPackages.handler(async ({ input, context }) => (await stock.listPackages(context.request, input)).map(packageToWire)),
    listMovements: os.listMovements.handler(async ({ input, context }) => (await stock.listMovements(context.request, input)).map(movementToWire)),

    available: os.available.handler(async ({ input, context }) => availableToWire(await stock.available(context.request, input))),
    availableMany: os.availableMany.handler(async ({ input, context }) => (await stock.availableMany(context.request, input)).map(availableToWire)),
    availableOn: os.availableOn.handler(async ({ input, context }) => stockOnToWire(await stock.availableOn(context.request, input))),
    inStockProducts: os.inStockProducts.handler(({ input, context }) => stock.inStockProducts(context.request, input)),
    expiryList: os.expiryList.handler(async ({ input, context }) => expiryListToWire(await stock.expiryList(context.request, input))),

    planDeductions: os.planDeductions.handler(async ({ input, context }) => deductionPlanToWire(await stock.planDeductions(context.request, input))),
    applyDeductions: os.applyDeductions.handler(async ({ input, context }) => (await stock.applyDeductions(context.request, input)).map(packageToWire)),
    undoCook: os.undoCook.handler(async ({ input, context }) => {
      await stock.undoCook(context.request, input);
      return null;
    }),
    checkUndoCook: os.checkUndoCook.handler(({ input, context }) => stock.checkUndoCook(context.request, input)),
    listShortfalls: os.listShortfalls.handler(async ({ context }) => (await stock.listShortfalls(context.request)).map(shortfallToWire)),

    listEvents: os.listEvents.handler(({ input, context }) => stock.listEvents(context.request, input)),
  });
}
