// The ai HTTP API: the contract's routes (`aiContract`) implemented over an `Ai`. The host mounts
// the result under `/ai`; each call carries the request context. A refusal (`AiFailure`) becomes the
// contract's named error with its `AiError` as data; anything else is a bug and passes through as a 500.
import { implement, ORPCError } from "@orpc/server";
import type { Ai } from "@gramstock/ai-contract/api";
import type { AiError } from "@gramstock/ai-contract/errors";
import { AiFailure } from "@gramstock/ai-contract/errors";
import { aiContract, aiRefusals, refusalNameOf } from "@gramstock/ai-contract/routes";
import type { StopSignal } from "@gramstock/ai-contract/provider";
import { invalidInputOf } from "@gramstock/shared/invalid-input";
import type { RequestContext } from "@gramstock/shared/request-context";

export interface AiCallContext {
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
        const data: AiError = { code: "invalid_input", ...invalid };
        throw new ORPCError("BAD_REQUEST", { status: aiRefusals.BAD_REQUEST.status, data, defined: true, cause: error });
      }
    }
    throw error;
  }
}

function isStopSignal(value: unknown): value is StopSignal {
  return typeof value === "object" && value !== null && "aborted" in value && "addEventListener" in value;
}

export function createAiRouter(ai: Ai) {
  const os = implement(aiContract)
    .$context<AiCallContext>()
    .use(async ({ next }) => {
      try {
        return await next();
      } catch (error) {
        if (error instanceof AiFailure) {
          const name = refusalNameOf(error.error);
          throw new ORPCError(name, { status: aiRefusals[name].status, data: error.error, defined: true, cause: error });
        }
        throw error;
      }
    });

  return os.router({
    getSettings: os.getSettings.handler(({ context }) => ai.getSettings(context.request)),
    updateSettings: os.updateSettings.handler(({ input, context }) => ai.updateSettings(context.request, input)),
    importRecipe: os.importRecipe.handler(({ input, context, signal }) => {
      // oRPC types it as an `AbortSignal`, a type this package doesn't have.
      const stop: unknown = signal;
      return ai.importRecipe(context.request, input, isStopSignal(stop) ? stop : undefined);
    }),
    listEvents: os.listEvents.handler(({ input, context }) => ai.listEvents(context.request, input)),
  });
}
