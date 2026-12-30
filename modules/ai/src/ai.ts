// The ai module (docs/features/k-ai-helpers): AI reads and suggests, and never writes to another module. It reads the
// catalog and recipes through read-only ports with a context that can't write, and reaches a model through the
// provider port. What is sent and what is answered are never logged or stored.
import type { Ai } from "@gramstock/ai-contract/api";
import type { CatalogForAi } from "@gramstock/ai-contract/catalog-port";
import { AiFailure } from "@gramstock/ai-contract/errors";
import type { AiError } from "@gramstock/ai-contract/errors";
import { SuggestFoodsInput, UpdateSettingsInput } from "@gramstock/ai-contract/inputs";
import type { SettingsView } from "@gramstock/ai-contract/inputs";
import { ProviderFailure } from "@gramstock/ai-contract/provider";
import type { FoodMatchProvider, MatchAnswer, MatchRequest, ProviderFailureCode, TokenUse } from "@gramstock/ai-contract/provider";
import type { SettingsRecord } from "@gramstock/ai-contract/records";
import type { RecipesForAi } from "@gramstock/ai-contract/recipes-port";
import type { AiStorage } from "@gramstock/ai-contract/storage";
import { timestampFromMillis, timestampToMillis } from "@gramstock/shared/dates";
import type { Timestamp } from "@gramstock/shared/dates";
import { EVENT_RETENTION_DAYS, ListEventsInput } from "@gramstock/shared/events";
import type { FoodId } from "@gramstock/shared/ids";
import type { RequestContext } from "@gramstock/shared/request-context";
import { checkAnswer } from "./answer.ts";
import { eventOf, publish } from "./events.ts";
import { fail, nextVersion, parseInput, readOnly, requirePermission } from "./support.ts";

/** What is logged of one call to the provider: never what was sent or answered. */
export interface ProviderCall {
  readonly outcome: "answered" | AiError["code"];
  readonly milliseconds: number;
  readonly usage: TokenUse | null;
}

export interface AiOptions {
  readonly storage: AiStorage;
  readonly catalog: CatalogForAi;
  readonly recipes: RecipesForAi;
  /** Null when the host has none set up. */
  readonly provider: FoodMatchProvider | null;
  readonly log?: (call: ProviderCall) => void;
  readonly now?: () => Timestamp;
}

export interface AiModule extends Ai {
  /** Deletes the events older than 30 days; returns how many. */
  pruneEvents(): Promise<number>;
}

const FAILURES = {
  not_set_up: "ai_not_set_up",
  unreachable: "ai_unreachable",
  rate_limited: "ai_rate_limited",
  declined: "ai_declined",
  answer_invalid: "ai_answer_invalid",
} as const satisfies Record<ProviderFailureCode, AiError["code"]>;

function systemNow(): Timestamp {
  return timestampFromMillis(Date.now());
}

export function createAi(options: AiOptions): AiModule {
  const { storage, catalog, recipes, provider } = options;
  const now = options.now ?? systemNow;

  const viewOf = (row: SettingsRecord | null): SettingsView => ({
    enabled: row?.enabled ?? false,
    provider: provider === null ? null : { name: provider.name, model: provider.model },
    updated_at: row?.updated_at ?? null,
  });

  /** Refuses unless the household turned AI on and the host has a provider. */
  async function ready(context: RequestContext): Promise<FoodMatchProvider> {
    requirePermission(context, "ai:read");
    const row = await storage.transaction((tx) => tx.getSettings());
    if (row?.enabled !== true) {
      return fail({ code: "ai_off" });
    }
    return provider ?? fail({ code: "ai_not_set_up" });
  }

  /** The food each of these lines finds by its name, as pasting would (E9a). */
  async function byName(context: RequestContext, lines: readonly string[]): Promise<(FoodId | null)[]> {
    if (lines.length === 0) {
      return [];
    }
    const read = await recipes.readPasted(context, { ingredients: lines.join("\n"), steps: "" });
    // A line read as a heading or as nothing would shift every answer after it.
    return read.lines.length === lines.length ? read.lines.map((line) => line.food_id) : fail({ code: "invalid_input", field: "lines", reason: "not_an_ingredient" });
  }

  /** The lines no food is found for by name, which alone are sent, and the categories sent with them. */
  async function requestFor(context: RequestContext, lines: readonly string[]) {
    const found = await byName(context, lines);
    const left = lines.flatMap((text, index) => (found[index] === null ? [{ text, index }] : []));
    const categories = left.length === 0 ? [] : await catalog.listLowestCategories(context);
    const request: MatchRequest = { lines: left.map((line) => line.text), categories: categories.map((category) => category.name) };
    return { found, left, categories, request };
  }

  /** Asks the provider and checks the answer. */
  async function ask(asked: FoodMatchProvider, request: MatchRequest) {
    const started = timestampToMillis(now());
    let answer: MatchAnswer | null = null;
    const record = (outcome: ProviderCall["outcome"]) => {
      options.log?.({ outcome, milliseconds: timestampToMillis(now()) - started, usage: answer?.usage ?? null });
    };
    try {
      answer = await asked.matchFoods(request);
    } catch (error) {
      if (error instanceof ProviderFailure) {
        const code = FAILURES[error.code];
        record(code);
        return fail({ code });
      }
      throw error;
    }
    const matches = checkAnswer(answer.matches, request.lines.length, request.categories.length);
    record(matches === null ? "ai_answer_invalid" : "answered");
    return matches ?? fail({ code: "ai_answer_invalid" });
  }

  return {
    async getSettings(context) {
      requirePermission(context, "ai:read");
      return viewOf(await storage.transaction((tx) => tx.getSettings()));
    },

    async updateSettings(context, raw) {
      requirePermission(context, "ai:write");
      if (context.role !== "owner") {
        return fail({ code: "owner_only" });
      }
      const input = parseInput(UpdateSettingsInput, raw);
      return storage.transaction(async (tx) => {
        const existing = await tx.getSettings();
        // A repeat changes nothing and publishes nothing.
        if ((existing?.enabled ?? false) === input.enabled) {
          return viewOf(existing);
        }
        if ((existing?.updated_at ?? null) !== input.expected_updated_at) {
          return fail({ code: "changed_since_read", current_updated_at: existing?.updated_at ?? null });
        }
        const stamp = now();
        const row: SettingsRecord = { enabled: input.enabled, created_at: existing?.created_at ?? stamp, updated_at: existing === null ? stamp : nextVersion(stamp, existing.updated_at) };
        await (existing === null ? tx.insertSettings(row) : tx.updateSettings(row));
        await publish(tx, stamp, { type: "ai.settings.changed", subject: "settings", data: {} });
        return viewOf(row);
      });
    },

    async previewSuggestions(context, raw) {
      await ready(context);
      const input = parseInput(SuggestFoodsInput, raw);
      const { request } = await requestFor(readOnly(context), input.lines);
      return { lines: [...request.lines], categories: [...request.categories] };
    },

    async suggestFoods(context, raw) {
      const asked = await ready(context);
      const input = parseInput(SuggestFoodsInput, raw);
      const reader = readOnly(context);
      const { found, left, categories, request } = await requestFor(reader, input.lines);
      if (left.length > 0) {
        const matches = await ask(asked, request);
        // The name goes first: it reaches parent categories and products, which aren't sent.
        const named = matches.filter((match) => match.name !== "");
        const foods = await byName(reader, named.map((match) => match.name)).catch((error: unknown) => {
          throw error instanceof AiFailure && error.error.code === "invalid_input" ? new AiFailure({ code: "ai_answer_invalid" }) : error;
        });
        const foodOfName = new Map(named.map((match, index) => [match, foods[index] ?? null]));
        for (const [index, line] of left.entries()) {
          const match = matches[index];
          if (match !== undefined) {
            found[line.index] = foodOfName.get(match) ?? (match.category === null ? null : (categories[match.category]?.id ?? null));
          }
        }
      }
      return { suggestions: found.map((food_id) => ({ food_id })) };
    },

    async listEvents(context, raw) {
      requirePermission(context, "ai:read");
      const input = parseInput(ListEventsInput, raw);
      return storage.transaction(async (tx) => (await tx.listEvents(input.after, input.limit)).map(eventOf));
    },

    async pruneEvents() {
      const cutoff = timestampFromMillis(timestampToMillis(now()) - EVENT_RETENTION_DAYS * 86_400_000);
      return storage.transaction((tx) => tx.deleteEventsBefore(cutoff));
    },
  };
}
