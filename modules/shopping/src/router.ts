// The shopping HTTP API: the contract's routes (`shoppingContract`) implemented over an `Shopping`. The host mounts
// the result under `/shopping`; each call carries the request context. A refusal (`ShoppingFailure`) becomes the
// contract's named error with its `ShoppingError` as data; anything else is a bug and passes through as a 500.
import { implement, ORPCError } from "@orpc/server";
import type { Shopping } from "@gramstock/shopping-contract/api";
import type { ShoppingError } from "@gramstock/shopping-contract/errors";
import { ShoppingFailure } from "@gramstock/shopping-contract/errors";
import { shoppingContract, shoppingRefusals, refusalNameOf } from "@gramstock/shopping-contract/routes";
import { invalidInputOf } from "@gramstock/shared/invalid-input";
import type { RequestContext } from "@gramstock/shared/request-context";
import { entryToWire } from "@gramstock/shopping-contract/wire";

export interface ShoppingCallContext {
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
        const data: ShoppingError = { code: "invalid_input", ...invalid };
        throw new ORPCError("BAD_REQUEST", { status: shoppingRefusals.BAD_REQUEST.status, data, defined: true, cause: error });
      }
    }
    throw error;
  }
}

export function createShoppingRouter(shopping: Shopping) {
  const os = implement(shoppingContract)
    .$context<ShoppingCallContext>()
    .use(async ({ next }) => {
      try {
        return await next();
      } catch (error) {
        if (error instanceof ShoppingFailure) {
          const name = refusalNameOf(error.error);
          throw new ORPCError(name, { status: shoppingRefusals[name].status, data: error.error, defined: true, cause: error });
        }
        throw error;
      }
    });

  return os.router({
    listEntries: os.listEntries.handler(async ({ context }) => (await shopping.listEntries(context.request)).map(entryToWire)),
    addEntry: os.addEntry.handler(async ({ input, context }) => entryToWire(await shopping.addEntry(context.request, input))),
    updateEntry: os.updateEntry.handler(async ({ input, context }) => entryToWire(await shopping.updateEntry(context.request, input))),
    tickEntry: os.tickEntry.handler(async ({ input, context }) => entryToWire(await shopping.tickEntry(context.request, input))),
    untickEntry: os.untickEntry.handler(async ({ input, context }) => entryToWire(await shopping.untickEntry(context.request, input))),
    removeEntry: os.removeEntry.handler(async ({ input, context }) => {
      await shopping.removeEntry(context.request, input);
      return null;
    }),
    clearTicked: os.clearTicked.handler(async ({ input, context }) => {
      await shopping.clearTicked(context.request, input);
      return null;
    }),
    listEvents: os.listEvents.handler(({ input, context }) => shopping.listEvents(context.request, input)),
  });
}
