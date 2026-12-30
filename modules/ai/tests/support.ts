// A fixture for the ai tests: the module on memory storage, a made-up food list, and a provider that answers what a
// test tells it to. No test calls a real provider.
import { expect } from "bun:test";
import { createMemoryStorage } from "@gramstock/ai-memory/memory-storage";
import { AiFailure } from "@gramstock/ai-contract/errors";
import type { AiError } from "@gramstock/ai-contract/errors";
import { ProviderFailure } from "@gramstock/ai-contract/provider";
import type { MatchRequest, ProviderFailureCode } from "@gramstock/ai-contract/provider";
import { timestampFromMillis } from "@gramstock/shared/dates";
import { FoodId, newId, PersonId, UserId } from "@gramstock/shared/ids";
import { RequestContext } from "@gramstock/shared/request-context";
import { createAi, type ProviderCall } from "../src/ai.ts";

export const EVERYTHING = ["ai:read", "ai:write", "catalog:read", "catalog:write", "recipes:read", "recipes:write"];

export function contextFor(permissions = EVERYTHING, role: "owner" | "member" = "owner"): RequestContext {
  return RequestContext.parse({ user: newId(UserId), person: newId(PersonId), locale: "en-GB", time_zone: "Europe/London", role, permissions });
}

export interface Answer {
  readonly line: number;
  readonly name: string;
  readonly category: number | null;
}

export function newFixture(options: { provider?: boolean } = {}) {
  let millis = Date.parse("2026-01-01T10:00:00.000Z");
  const foods = new Map<string, FoodId>();
  const categories: { id: FoodId; name: string }[] = [];
  const sent: MatchRequest[] = [];
  const logged: ProviderCall[] = [];
  const seen: RequestContext[] = [];
  let answer: unknown = [];
  let failure: ProviderFailureCode | null = null;

  const ai = createAi({
    storage: createMemoryStorage(),
    catalog: {
      listLowestCategories: (context) => {
        seen.push(context);
        return Promise.resolve([...categories]);
      },
    },
    recipes: {
      // Finds a food whose name is the whole line, which is enough to tell the two ways apart.
      readPasted: (context, input) => {
        seen.push(context);
        const lines = input.ingredients.split("\n").map((text) => ({ text, food_id: foods.get(text.toLowerCase()) ?? null, amount: null, optional: false, note: null, step: 0 }));
        return Promise.resolve({ lines, headings: [], steps: { texts: [], by: "lines" as const }, problems: [] });
      },
    },
    provider:
      options.provider === false
        ? null
        : {
            name: "test",
            model: "test-model",
            matchFoods: (request) => {
              sent.push(request);
              return failure === null ? Promise.resolve({ matches: answer, usage: { input_tokens: 10, output_tokens: 5 } }) : Promise.reject(new ProviderFailure(failure));
            },
          },
    log: (call) => logged.push(call),
    now: () => timestampFromMillis(millis),
  });
  const home = contextFor();
  return {
    ai,
    home,
    sent,
    logged,
    seen,
    advance: (ms: number) => {
      millis += ms;
    },
    food: (name: string): FoodId => {
      const id = newId(FoodId);
      foods.set(name.toLowerCase(), id);
      return id;
    },
    category: (name: string): FoodId => {
      const id = newId(FoodId);
      categories.push({ id, name });
      return id;
    },
    answers: (matches: unknown) => {
      answer = matches;
    },
    fails: (code: ProviderFailureCode) => {
      failure = code;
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
