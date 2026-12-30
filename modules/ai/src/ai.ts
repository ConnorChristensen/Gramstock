// The ai module (docs/features/k-ai-helpers): AI reads and suggests, and never writes to another module. It reads the
// catalog and recipes through read-only ports with a context that can't write, and reaches a model through the
// provider port. What is sent and what is answered are never logged or stored.
import type { Ai } from "@gramstock/ai-contract/api";
import type { CatalogForAi } from "@gramstock/ai-contract/catalog-port";
import type { AiError } from "@gramstock/ai-contract/errors";
import { ImportRecipeWithAiInput, UpdateSettingsInput } from "@gramstock/ai-contract/inputs";
import type { ImportedIngredient, RecipeImport, SettingsView } from "@gramstock/ai-contract/inputs";
import { ProviderFailure } from "@gramstock/ai-contract/provider";
import type { AiProvider, ProviderFailureCode, RecipeRequest, StopSignal, TokenUse } from "@gramstock/ai-contract/provider";
import type { SettingsRecord } from "@gramstock/ai-contract/records";
import type { RecipesForAi } from "@gramstock/ai-contract/recipes-port";
import type { AiStorage } from "@gramstock/ai-contract/storage";
import { timestampFromMillis, timestampToMillis } from "@gramstock/shared/dates";
import type { Timestamp } from "@gramstock/shared/dates";
import type { FoodId } from "@gramstock/shared/ids";
import type { RequestContext } from "@gramstock/shared/request-context";
import { EVENT_RETENTION_DAYS, ListEventsInput } from "@gramstock/shared/events";
import { checkAnswer, type ReadRecipe } from "./answer.ts";
import { eventOf, publish } from "./events.ts";
import { fail, nextVersion, parseInput, readOnly, requirePermission } from "./support.ts";

/** What is logged of one call to the provider: never what was sent or answered. */
export interface ProviderCall {
  readonly outcome: "answered" | "stopped" | AiError["code"];
  readonly milliseconds: number;
  readonly usage: TokenUse | null;
}

export interface AiOptions {
  readonly storage: AiStorage;
  readonly catalog: CatalogForAi;
  readonly recipes: RecipesForAi;
  /** Null when the host has none set up. */
  readonly provider: AiProvider | null;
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
  page_unreadable: "ai_page_unreadable",
} as const satisfies Record<ProviderFailureCode, AiError["code"]>;

/** Two names are one category when they differ only in case or in how they are spaced. */
function nameKey(name: string): string {
  return name.toLowerCase().replace(/\s+/gu, " ").trim();
}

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
  async function ready(context: RequestContext): Promise<AiProvider> {
    requirePermission(context, "ai:read");
    const row = await storage.transaction((tx) => tx.getSettings());
    if (row?.enabled !== true) {
      return fail({ code: "ai_off" });
    }
    return provider ?? fail({ code: "ai_not_set_up" });
  }

  /** Asks the provider and checks the answer. */
  async function ask(asked: AiProvider, request: RecipeRequest, signal: StopSignal | undefined): Promise<ReadRecipe> {
    const started = timestampToMillis(now());
    let usage: TokenUse | null = null;
    const record = (outcome: ProviderCall["outcome"]) => {
      options.log?.({ outcome, milliseconds: timestampToMillis(now()) - started, usage });
    };
    let answer: unknown;
    try {
      const reply = await asked.readRecipe(request, signal);
      answer = reply.recipe;
      usage = reply.usage;
    } catch (error) {
      if (error instanceof ProviderFailure) {
        const code = FAILURES[error.code];
        record(signal?.aborted === true ? "stopped" : code);
        return fail({ code });
      }
      throw error;
    }
    const recipe = checkAnswer(answer, request.categories.length);
    if (recipe === null || recipe === "none") {
      const code = recipe === null ? "ai_answer_invalid" : "ai_no_recipe";
      record(code);
      return fail({ code });
    }
    record("answered");
    return recipe;
  }

  /**
   * The food each new category's name already finds among all foods, products too, as pasting would (E9a): a new
   * category is a last resort.
   */
  async function foundByName(context: RequestContext, names: readonly string[]) {
    const found = new Map<string, { id: FoodId; measure: "g" | "ml" }>();
    if (names.length === 0) {
      return found;
    }
    const read = await recipes.readPasted(context, { ingredients: names.join("\n"), steps: "" });
    // A name read as a heading or as nothing would shift every one after it.
    if (read.lines.length !== names.length) {
      return fail({ code: "ai_answer_invalid" });
    }
    const ids = read.lines.flatMap((line) => (line.food_id === null ? [] : [line.food_id]));
    const foods = ids.length === 0 ? [] : await catalog.getFoods(context, { ids: [...new Set(ids)] });
    const measures = new Map(foods.map((view) => [view.food.id, view.food.measure]));
    for (const [index, line] of read.lines.entries()) {
      const measure = line.food_id === null ? undefined : measures.get(line.food_id);
      const name = names[index];
      if (line.food_id !== null && measure !== undefined && name !== undefined) {
        found.set(nameKey(name), { id: line.food_id, measure });
      }
    }
    return found;
  }

  /** The answer with each line's food: a category by its number, or a new one that no food's name already answers. */
  async function filledIn(context: RequestContext, recipe: ReadRecipe, categories: Awaited<ReturnType<CatalogForAi["listCategories"]>>): Promise<RecipeImport> {
    // Lines that name one new category share it, in the unit the first of them gave.
    const fresh = new Map<string, NonNullable<ReadRecipe["ingredients"][number]["new_category"]>>();
    for (const { new_category: category } of recipe.ingredients) {
      if (category !== null && !fresh.has(nameKey(category.name))) {
        fresh.set(nameKey(category.name), category);
      }
    }
    const found = await foundByName(context, [...fresh.values()].map((category) => category.name));
    const ingredients = recipe.ingredients.map((line): ImportedIngredient => {
      const { step, amount, original, original_amount, original_unit, note, optional } = line;
      const rest = { step: step - 1, original, original_amount, original_unit, note, optional };
      if (line.new_category === null) {
        const category = categories[(line.category ?? 0) - 1];
        return category === undefined ? fail({ code: "ai_answer_invalid" }) : { ...rest, food: { kind: "existing", food_id: category.id }, amount };
      }
      const key = nameKey(line.new_category.name);
      const known = found.get(key);
      const first = fresh.get(key) ?? line.new_category;
      const measure = known?.measure ?? first.unit;
      return {
        ...rest,
        food: known === undefined ? { kind: "new", name: first.name, measure } : { kind: "existing", food_id: known.id },
        // An amount worked out in g says nothing about a food measured in ml.
        amount: measure === line.new_category.unit ? amount : null,
      };
    });
    return {
      name: recipe.name,
      type: recipe.type,
      no_cooking: recipe.no_cooking,
      finished_weight_g: recipe.finished_weight_g,
      steps: recipe.steps.map(({ text, original }) => ({ text, original: original.trim() === "" || original.trim() === text ? null : original })),
      ingredients,
    };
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

    async importRecipe(context, raw, signal) {
      const asked = await ready(context);
      const input = parseInput(ImportRecipeWithAiInput, raw);
      const reader = readOnly(context);
      const categories = await catalog.listCategories(reader);
      const source = "url" in input ? ({ kind: "link", url: input.url } as const) : ({ kind: "text", text: input.text } as const);
      const recipe = await ask(asked, { source, categories: categories.map(({ name, measure }) => ({ name, measure })) }, signal);
      return filledIn(reader, recipe, categories);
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
