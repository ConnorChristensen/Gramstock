// A fixture for the ai tests: the module on memory storage, with a made-up provider. No test calls a real provider.
import { expect } from "bun:test";
import { createMemoryStorage } from "@gramstock/ai-memory/memory-storage";
import { AiFailure } from "@gramstock/ai-contract/errors";
import type { AiError } from "@gramstock/ai-contract/errors";
import { timestampFromMillis } from "@gramstock/shared/dates";
import { newId, PersonId, UserId } from "@gramstock/shared/ids";
import { RequestContext } from "@gramstock/shared/request-context";
import { createAi } from "../src/ai.ts";

export function contextFor(permissions = ["ai:read", "ai:write"], role: "owner" | "member" = "owner"): RequestContext {
  return RequestContext.parse({ user: newId(UserId), person: newId(PersonId), locale: "en-GB", time_zone: "Europe/London", role, permissions });
}

export function newFixture(options: { provider?: boolean } = {}) {
  let millis = Date.parse("2026-01-01T10:00:00.000Z");
  const ai = createAi({
    storage: createMemoryStorage(),
    provider: options.provider === false ? null : { name: "test", model: "test-model" },
    now: () => timestampFromMillis(millis),
  });
  const home = contextFor();
  return {
    ai,
    home,
    advance: (ms: number) => {
      millis += ms;
    },
    turnOn: () => ai.updateSettings(home, { enabled: true, expected_updated_at: null }),
  };
}

export async function refusal(work: () => Promise<unknown>): Promise<AiError> {
  try {
    await work();
  } catch (error) {
    if (error instanceof AiFailure) {
      return error.error;
    }
    throw error;
  }
  return expect.unreachable("the call was not refused");
}
