// A fixture for the ai tests: the module on memory storage, with a made-up provider. No test calls a real provider.
import { expect } from "bun:test";
import { createMemoryStorage } from "@gramstock/ai-memory/memory-storage";
import { AiFailure } from "@gramstock/ai-contract/errors";
import type { AiError } from "@gramstock/ai-contract/errors";
import { ProviderFailure } from "@gramstock/ai-contract/provider";
import type { ProviderFailureCode, RecipeRequest } from "@gramstock/ai-contract/provider";
import { timestampFromMillis } from "@gramstock/shared/dates";
import { FoodId, newId, PersonId, UserId } from "@gramstock/shared/ids";
import { RequestContext } from "@gramstock/shared/request-context";
import { createAi, type ProviderCall } from "../src/ai.ts";

export const EVERYTHING = ["ai:read", "ai:write", "catalog:read", "catalog:write", "recipes:read", "recipes:write"];

export function contextFor(permissions = EVERYTHING, role: "owner" | "member" = "owner"): RequestContext {
  return RequestContext.parse({ user: newId(UserId), person: newId(PersonId), locale: "en-GB", time_zone: "Europe/London", role, permissions });
}

export function newFixture(options: { provider?: boolean } = {}) {
  let millis = Date.parse("2026-01-01T10:00:00.000Z");
  const categories: { id: FoodId; name: string; measure: "g" | "ml" }[] = [];
  /** Foods that aren't sent, such as products, by their name in small letters. */
  const others = new Map<string, { id: FoodId; measure: "g" | "ml" }>();
  const sent: RecipeRequest[] = [];
  const logged: ProviderCall[] = [];
  const seen: RequestContext[] = [];
  let answer: unknown = null;
  let failure: ProviderFailureCode | null = null;
  const allFoods = () => new Map([...others, ...categories.map((category) => [category.name.toLowerCase(), category] as const)]);

  const ai = createAi({
    storage: createMemoryStorage(),
    catalog: {
      listCategories: (context) => {
        seen.push(context);
        return Promise.resolve([...categories]);
      },
      getFoods: (context, { ids }) => {
        seen.push(context);
        const byId = new Map([...allFoods().values()].map((food) => [food.id, food]));
        return Promise.resolve(ids.flatMap((id) => {
          const found = byId.get(id);
          return found === undefined ? [] : [{ food: { id: found.id, measure: found.measure } }];
        }));
      },
    },
    recipes: {
      // Finds a food whose name is the whole line, which is enough to tell what was looked up.
      readPasted: (context, input) => {
        seen.push(context);
        const lines = input.ingredients.split("\n").map((text) => ({ text, food_id: allFoods().get(text.toLowerCase())?.id ?? null, amount: null, optional: false, note: null, step: 0 }));
        return Promise.resolve({ lines, headings: [], steps: { texts: [], by: "lines" as const }, problems: [] });
      },
    },
    provider:
      options.provider === false
        ? null
        : {
            name: "test",
            model: "test-model",
            readRecipe: (request) => {
              sent.push(request);
              return failure === null ? Promise.resolve({ recipe: answer, usage: { input_tokens: 10, output_tokens: 5 } }) : Promise.reject(new ProviderFailure(failure));
            },
          },
    log: (call) => logged.push(call),
    now: () => timestampFromMillis(millis),
  });
  const home = contextFor();
  const food = (name: string, measure: "g" | "ml") => ({ id: newId(FoodId), name, measure });
  return {
    ai,
    home,
    sent,
    logged,
    seen,
    advance: (ms: number) => {
      millis += ms;
    },
    category: (name: string, measure: "g" | "ml" = "g"): FoodId => {
      const made = food(name, measure);
      categories.push(made);
      return made.id;
    },
    product: (name: string, measure: "g" | "ml" = "g"): FoodId => {
      const made = food(name, measure);
      others.set(name.toLowerCase(), made);
      return made.id;
    },
    answers: (recipe: unknown) => {
      answer = recipe;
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
