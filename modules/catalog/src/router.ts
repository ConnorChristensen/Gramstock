// The catalog's HTTP API: the contract's routes (`catalogContract`) implemented over a `Catalog`. A
// missing route, or a wrong input or output type, is a compile error. The host mounts the result under
// `/catalog`; each call carries the request context the host built after checking who is calling.
// A refusal (`CatalogFailure`) becomes the contract's named error with its `CatalogError` as data and
// the HTTP status of its kind; anything else is a bug and passes through as a 500.
import { implement, ORPCError } from "@orpc/server";
import type { CatalogError } from "@gramstock/catalog-contract/errors";
import type { Catalog } from "@gramstock/catalog-contract/api";
import { CatalogFailure } from "@gramstock/catalog-contract/errors";
import { catalogContract, catalogRefusals, refusalNameOf } from "@gramstock/catalog-contract/routes";
import { barcodeMatchToWire, densityViewToWire, foodViewToWire } from "@gramstock/catalog-contract/wire";
import { invalidInputOf } from "@gramstock/shared/invalid-input";
import type { RequestContext } from "@gramstock/shared/request-context";

/** What the host gives every call: who is asking (ERD section 12). */
export interface CatalogCallContext {
  readonly request: RequestContext;
}

/**
 * For the handler that serves the router (`clientInterceptors`): an input the contract's schema refused
 * becomes the catalog's own `invalid_input` refusal, with the field and the schema's code, instead of
 * oRPC's English "Input validation failed".
 */
export async function refuseInvalidInput<Result>(options: { next: () => Promise<Result> }): Promise<Result> {
  try {
    return await options.next();
  } catch (error) {
    if (error instanceof ORPCError && error.code === "BAD_REQUEST" && !error.defined) {
      const invalid = invalidInputOf(error.cause);
      if (invalid !== null) {
        const data: CatalogError = { code: "invalid_input", ...invalid };
        throw new ORPCError("BAD_REQUEST", { status: catalogRefusals.BAD_REQUEST.status, data, defined: true, cause: error });
      }
    }
    throw error;
  }
}

export function createCatalogRouter(catalog: Catalog) {
  const os = implement(catalogContract)
    .$context<CatalogCallContext>()
    .use(async ({ next }) => {
      try {
        return await next();
      } catch (error) {
        if (error instanceof CatalogFailure) {
          const name = refusalNameOf(error.error);
          throw new ORPCError(name, { status: catalogRefusals[name].status, data: error.error, defined: true, cause: error });
        }
        throw error;
      }
    });

  return os.router({
    createFood: os.createFood.handler(async ({ input, context }) => foodViewToWire(await catalog.createFood(context.request, input))),
    getFood: os.getFood.handler(async ({ input, context }) => foodViewToWire(await catalog.getFood(context.request, input))),
    getFoods: os.getFoods.handler(async ({ input, context }) => (await catalog.getFoods(context.request, input)).map(foodViewToWire)),
    densities: os.densities.handler(async ({ input, context }) => (await catalog.densities(context.request, input)).map(densityViewToWire)),
    listFoods: os.listFoods.handler(async ({ context }) => (await catalog.listFoods(context.request)).map(foodViewToWire)),
    listLowestCategories: os.listLowestCategories.handler(({ context }) => catalog.listLowestCategories(context.request)),
    updateFood: os.updateFood.handler(async ({ input, context }) => foodViewToWire(await catalog.updateFood(context.request, input))),
    archiveFood: os.archiveFood.handler(async ({ input, context }) => foodViewToWire(await catalog.archiveFood(context.request, input))),

    saveDish: os.saveDish.handler(async ({ input, context }) => foodViewToWire(await catalog.saveDish(context.request, input))),
    archiveDish: os.archiveDish.handler(async ({ input, context }) => foodViewToWire(await catalog.archiveDish(context.request, input))),

    listMemberships: os.listMemberships.handler(({ context }) => catalog.listMemberships(context.request)),
    addMembership: os.addMembership.handler(({ input, context }) => catalog.addMembership(context.request, input)),
    removeMembership: os.removeMembership.handler(async ({ input, context }) => {
      await catalog.removeMembership(context.request, input);
      return null;
    }),
    ancestors: os.ancestors.handler(async ({ input, context }) => (await catalog.ancestors(context.request, input)).map(({ category, distance }) => ({ category, distance }))),
    descendants: os.descendants.handler(async ({ input, context }) => (await catalog.descendants(context.request, input)).map(foodViewToWire)),
    parents: os.parents.handler(async ({ input, context }) => (await catalog.parents(context.request, input)).map(foodViewToWire)),
    browse: os.browse.handler(async ({ input, context }) => (await catalog.browse(context.request, input)).map(foodViewToWire)),

    setBarcode: os.setBarcode.handler(async ({ input, context }) => catalog.setBarcode(context.request, input)),
    replaceBarcode: os.replaceBarcode.handler(async ({ input, context }) => catalog.replaceBarcode(context.request, input)),
    removeBarcode: os.removeBarcode.handler(async ({ input, context }) => {
      await catalog.removeBarcode(context.request, input);
      return null;
    }),
    findByBarcode: os.findByBarcode.handler(async ({ input, context }) => barcodeMatchToWire(await catalog.findByBarcode(context.request, input))),
    listBarcodes: os.listBarcodes.handler(async ({ input, context }) => catalog.listBarcodes(context.request, input)),
    listAllBarcodes: os.listAllBarcodes.handler(async ({ context }) => catalog.listAllBarcodes(context.request)),

    setExternalRef: os.setExternalRef.handler(({ input, context }) => catalog.setExternalRef(context.request, input)),
    externalRefs: os.externalRefs.handler(({ input, context }) => catalog.externalRefs(context.request, input)),

    findSameProduct: os.findSameProduct.handler(async ({ input, context }) => {
      const found = await catalog.findSameProduct(context.request, input);
      return found === null ? null : foodViewToWire(found);
    }),
    likeProducts: os.likeProducts.handler(({ input, context }) => catalog.likeProducts(context.request, input)),
    findDuplicates: os.findDuplicates.handler(async ({ input, context }) => (await catalog.findDuplicates(context.request, input)).map(foodViewToWire)),

    chooseInheritance: os.chooseInheritance.handler(({ input, context }) => catalog.chooseInheritance(context.request, input)),
    clearInheritance: os.clearInheritance.handler(async ({ input, context }) => {
      await catalog.clearInheritance(context.request, input);
      return null;
    }),
    inheritanceChoices: os.inheritanceChoices.handler(({ input, context }) => catalog.inheritanceChoices(context.request, input)),

    personSettings: os.personSettings.handler(({ context }) => catalog.personSettings(context.request)),
    updatePersonSettings: os.updatePersonSettings.handler(({ input, context }) => catalog.updatePersonSettings(context.request, input)),

    listEvents: os.listEvents.handler(({ input, context }) => catalog.listEvents(context.request, input)),
  });
}
