// The identity HTTP API: the contract's routes (`identityContract`) implemented over an `Identity`. The host mounts
// the result under `/identity`; each call carries the request context. A refusal (`IdentityFailure`) becomes the
// contract's named error with its `IdentityError` as data; anything else is a bug and passes through as a 500.
import { implement, ORPCError } from "@orpc/server";
import type { Identity } from "@gramstock/identity-contract/api";
import type { IdentityError } from "@gramstock/identity-contract/errors";
import { IdentityFailure } from "@gramstock/identity-contract/errors";
import { identityContract, identityRefusals, refusalNameOf } from "@gramstock/identity-contract/routes";
import { invalidInputOf } from "@gramstock/shared/invalid-input";
import type { RequestContext } from "@gramstock/shared/request-context";

export interface IdentityCallContext {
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
        const data: IdentityError = { code: "invalid_input", ...invalid };
        throw new ORPCError("BAD_REQUEST", { status: identityRefusals.BAD_REQUEST.status, data, defined: true, cause: error });
      }
    }
    throw error;
  }
}

export function createIdentityRouter(identity: Identity) {
  const os = implement(identityContract)
    .$context<IdentityCallContext>()
    .use(async ({ next }) => {
      try {
        return await next();
      } catch (error) {
        if (error instanceof IdentityFailure) {
          const name = refusalNameOf(error.error);
          throw new ORPCError(name, { status: identityRefusals[name].status, data: error.error, defined: true, cause: error });
        }
        throw error;
      }
    });

  return os.router({
    getHousehold: os.getHousehold.handler(({ context }) => identity.getHousehold(context.request)),
    updateHousehold: os.updateHousehold.handler(({ input, context }) => identity.updateHousehold(context.request, input)),
    getMe: os.getMe.handler(({ context }) => identity.getMe(context.request)),
    listPeople: os.listPeople.handler(({ input, context }) => identity.listPeople(context.request, input)),
    getPerson: os.getPerson.handler(({ input, context }) => identity.getPerson(context.request, input)),
    addPerson: os.addPerson.handler(({ input, context }) => identity.addPerson(context.request, input)),
    updatePerson: os.updatePerson.handler(({ input, context }) => identity.updatePerson(context.request, input)),
    archivePerson: os.archivePerson.handler(({ input, context }) => identity.archivePerson(context.request, input)),
    listInvites: os.listInvites.handler(({ context }) => identity.listInvites(context.request)),
    createInvite: os.createInvite.handler(({ input, context }) => identity.createInvite(context.request, input)),
    withdrawInvite: os.withdrawInvite.handler(async ({ input, context }) => {
      await identity.withdrawInvite(context.request, input);
      return null;
    }),
    listEvents: os.listEvents.handler(({ input, context }) => identity.listEvents(context.request, input)),
  });
}
