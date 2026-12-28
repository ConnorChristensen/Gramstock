// Templates (E12): what a meal is made of, saved whole. A template has no dish, so a save writes to this module
// only and can't make a loop. The catalog is asked about the foods first, outside the transaction; what is stored
// is then read, checked and written in one, so two saves of a template can't both pass the version check.
import type { FoodView } from "@gramstock/catalog-contract/inputs";
import type { Recipes } from "@gramstock/recipes-contract/api";
import type { CatalogForRecipes } from "@gramstock/recipes-contract/catalog-port";
import { CreateTemplateInput, TemplateIdInput, UpdateTemplateInput } from "@gramstock/recipes-contract/inputs";
import type { TemplatePartCommand, TemplateView } from "@gramstock/recipes-contract/inputs";
import type { TemplateChoiceRecord, TemplatePartRecord, TemplateRecord } from "@gramstock/recipes-contract/records";
import type { RecipesStorage, RecipesTransaction } from "@gramstock/recipes-contract/storage";
import type { Grams } from "@gramstock/shared/amounts/gram";
import type { Timestamp } from "@gramstock/shared/dates";
import type { FoodId, RecipeTemplateId, RecipeTemplatePartId } from "@gramstock/shared/ids";
import type { RequestContext } from "@gramstock/shared/request-context";
import { foodsById } from "./catalog-access.ts";
import type { PartToFill } from "./cookable-template.ts";
import { publish } from "./events.ts";
import { fail, nextVersion, parseInput, positiveGrams, requirePermission } from "./support.ts";

type Templates = Pick<Recipes, "createTemplate" | "updateTemplate" | "archiveTemplate" | "getTemplate" | "listTemplates">;

export interface TemplatesOptions {
  readonly storage: RecipesStorage;
  readonly catalog: CatalogForRecipes;
  readonly now: () => Timestamp;
}

/** A template with its parts by position and all their choices. */
export interface Contents {
  readonly template: TemplateRecord;
  readonly parts: readonly TemplatePartRecord[];
  readonly choices: readonly TemplateChoiceRecord[];
}

function choicesOf(part: TemplatePartCommand): { food_id: FoodId; amount_each: TemplateChoiceRecord["amount_each"] }[] {
  switch (part.kind) {
    case "category":
      return part.choices.map(({ food_id }) => ({ food_id, amount_each: null }));
    case "one_food":
      return [{ food_id: part.food_id, amount_each: null }];
    case "several_foods":
      return part.choices;
  }
}

/** The rules on a save that need no other module. */
function checkParts(parts: readonly TemplatePartCommand[]): void {
  if (parts.length === 0) {
    fail({ code: "no_parts" });
  }
  const ids = new Set<string>();
  for (const [index, part] of parts.entries()) {
    if (ids.has(part.id)) {
      fail({ code: "invalid_input", field: `parts.${String(index)}.id`, reason: "duplicate_id" });
    }
    ids.add(part.id);
    const foods = new Set<FoodId>();
    for (const { food_id } of choicesOf(part)) {
      if (foods.has(food_id)) {
        fail({ code: "food_twice_in_part", part_id: part.id, food_id });
      }
      foods.add(food_id);
    }
    if (part.kind !== "one_food") {
      if (part.max_count < part.min_count) {
        fail({ code: "invalid_input", field: `parts.${String(index)}.max_count`, reason: "below_minimum" });
      }
      if (foods.size < Math.max(1, part.min_count)) {
        fail({ code: "too_few_choices", part_id: part.id, min_count: part.min_count, choices: foods.size });
      }
    }
  }
}

/** Every food and category must exist and be in the food list, and foods are ticked from a category. */
function checkFoods(parts: readonly TemplatePartCommand[], foods: ReadonlyMap<FoodId, FoodView>): void {
  const require = (id: FoodId): FoodView => {
    const view = foods.get(id) ?? fail({ code: "food_not_found", food_id: id });
    return view.food.archived_at === null ? view : fail({ code: "food_archived", food_id: id });
  };
  for (const part of parts) {
    if (part.kind === "category" && require(part.category_id).kind !== "category") {
      fail({ code: "not_a_category", food_id: part.category_id });
    }
    for (const { food_id } of choicesOf(part)) {
      require(food_id);
    }
  }
}

/** The rows a save asks for. */
function rowsFor(id: RecipeTemplateId, sent: readonly TemplatePartCommand[], stamp: Timestamp): Pick<Contents, "parts" | "choices"> {
  const times = { created_at: stamp, updated_at: stamp };
  return {
    parts: sent.map((part, position) => ({
      id: part.id,
      template_id: id,
      position,
      kind: part.kind,
      category_id: part.kind === "category" ? part.category_id : null,
      name: part.kind === "several_foods" ? part.name : null,
      min_count: part.min_count,
      max_count: part.kind === "one_food" ? 1 : part.max_count,
      amount_each: part.kind === "several_foods" ? null : part.amount_each,
      instructions: part.instructions,
      ...times,
    })),
    choices: sent.flatMap((part) => choicesOf(part).map((choice) => ({ part_id: part.id, ...choice, ...times }))),
  };
}

/** The rows with the same key together, each group in the order given. */
function groupBy<Row, Key>(rows: readonly Row[], keyOf: (row: Row) => Key): Map<Key, Row[]> {
  const groups = new Map<Key, Row[]>();
  for (const row of rows) {
    const group = groups.get(keyOf(row));
    if (group === undefined) {
      groups.set(keyOf(row), [row]);
    } else {
      group.push(row);
    }
  }
  return groups;
}

export function choicesByPart(choices: readonly TemplateChoiceRecord[]): ReadonlyMap<RecipeTemplatePartId, readonly TemplateChoiceRecord[]> {
  return groupBy(choices, (choice) => choice.part_id);
}

/** Every template that isn't deleted. */
export function standingTemplates(storage: RecipesStorage): Promise<Contents[]> {
  return storage.transaction(async (tx) => {
    const parts = groupBy(await tx.listTemplateParts(null), (part) => part.template_id);
    const choices = groupBy(await tx.listTemplateChoices(null), (choice) => choice.part_id);
    return (await tx.listTemplates())
      .filter((template) => template.archived_at === null)
      .map((template): Contents => {
        const own = parts.get(template.id) ?? [];
        return { template, parts: own, choices: own.flatMap((part) => choices.get(part.id) ?? []) };
      });
  });
}

function choiceKey(choice: TemplateChoiceRecord): string {
  return `${choice.part_id} ${choice.food_id}`;
}

/** What the person typed, as text, to tell whether a repeated or unchanged save would change anything. Choices have no order. */
function typed({ template, parts, choices }: Contents): string {
  return JSON.stringify([
    template.name,
    parts.map((part) => [part.id, part.kind, part.category_id, part.name, part.min_count, part.max_count, part.amount_each, part.instructions]),
    choices.map((choice) => [choiceKey(choice), choice.amount_each]).sort(([a], [b]) => (String(a) < String(b) ? -1 : 1)),
  ]);
}

function foodsIn({ parts, choices }: Pick<Contents, "parts" | "choices">): FoodId[] {
  return [...new Set([...parts.flatMap((part) => part.category_id ?? []), ...choices.map((choice) => choice.food_id)])];
}

function viewOf(contents: Contents, foods: ReadonlyMap<FoodId, FoodView>, cooked: ReadonlyMap<RecipeTemplateId, Timestamp>): TemplateView {
  return {
    template: contents.template,
    parts: contents.parts.map((part) => ({ ...part, choices: contents.choices.filter((choice) => choice.part_id === part.id) })),
    deleted_food_ids: foodsIn(contents).filter((id) => foods.get(id)?.food.archived_at !== null),
    last_cooked_at: cooked.get(contents.template.id) ?? null,
  };
}

/** F14: when a meal made from each template was last cooked, those undone left out. */
async function lastCookedIn(tx: RecipesTransaction): Promise<Map<RecipeTemplateId, Timestamp>> {
  const from = new Map((await tx.listRecipes()).map((recipe) => [recipe.id, recipe.from_template_id]));
  const last = new Map<RecipeTemplateId, Timestamp>();
  for (const cook of await tx.listCooks(null)) {
    const template = from.get(cook.recipe_id) ?? null;
    const before = template === null ? undefined : last.get(template);
    if (template !== null && cook.undone_at === null && (before === undefined || cook.cooked_at > before)) {
      last.set(template, cook.cooked_at);
    }
  }
  return last;
}

async function contentsIn(tx: RecipesTransaction, id: RecipeTemplateId): Promise<Contents | null> {
  const template = await tx.getTemplate(id);
  return template === null ? null : { template, parts: await tx.listTemplateParts(id), choices: await tx.listTemplateChoices(id) };
}

export async function requireIn(tx: RecipesTransaction, id: RecipeTemplateId): Promise<Contents> {
  return (await contentsIn(tx, id)) ?? fail({ code: "template_not_found", template_id: id });
}

/** Refuses a part ID that another template has. */
async function requireFreeIds(tx: RecipesTransaction, { template, parts }: Contents): Promise<void> {
  for (const part of parts) {
    const known = await tx.getTemplatePart(part.id);
    if (known !== null && known.template_id !== template.id) {
      fail({ code: "id_in_use", id: part.id });
    }
  }
}

/** The template with only those of its foods still in the food list. */
export function withoutDeleted(contents: Contents, foods: ReadonlyMap<FoodId, FoodView>): Contents {
  return { ...contents, choices: contents.choices.filter((choice) => foods.get(choice.food_id)?.food.archived_at === null) };
}

/** One person's amount this many times, which has to be one that can be held. */
export function timesEach(each: number, times: number): Grams {
  // A whole number times one with 3 decimals has no more than 3 itself, but the multiplication can leave a trace.
  return positiveGrams(Number((each * times).toFixed(3)), "times");
}

/** E8: the parts a bowl can't do without, each to its minimum, with one person's amount of each food, or that many times it. */
export function partsToFill({ parts, choices }: Contents, times = 1): PartToFill[] {
  const byPart = choicesByPart(choices);
  return parts
    .filter((part) => part.min_count > 0)
    .map((part) => ({
      id: part.id,
      picks: part.min_count,
      choices: (byPart.get(part.id) ?? []).flatMap((choice) => {
        // A part of several foods has an amount on each, the others one for the part.
        const each = choice.amount_each ?? part.amount_each;
        return each === null ? [] : [{ food: choice.food_id, amount: timesEach(each, times) }];
      }),
    }));
}

export function createTemplates({ storage, catalog, now }: TemplatesOptions): Templates {
  async function read(context: RequestContext, id: RecipeTemplateId): Promise<TemplateView> {
    const { contents, cooked } = await storage.transaction(async (tx) => ({ contents: await requireIn(tx, id), cooked: await lastCookedIn(tx) }));
    return viewOf(contents, await foodsById(catalog, context, foodsIn(contents)), cooked);
  }

  /** Refuses parts that can't be saved, by themselves or because of their foods. */
  async function check(context: RequestContext, parts: readonly TemplatePartCommand[]): Promise<void> {
    checkParts(parts);
    const ids = parts.flatMap((part) => [...(part.kind === "category" ? [part.category_id] : []), ...choicesOf(part).map((choice) => choice.food_id)]);
    checkFoods(parts, await foodsById(catalog, context, ids));
  }

  return {
    async createTemplate(context, raw) {
      requirePermission(context, "recipes:write");
      const input = parseInput(CreateTemplateInput, raw);
      await check(context, input.parts);
      await storage.transaction(async (tx) => {
        const stamp = now();
        const template: TemplateRecord = { id: input.id, name: input.name, archived_at: null, created_at: stamp, updated_at: stamp };
        const contents: Contents = { template, ...rowsFor(input.id, input.parts, stamp) };
        const existing = await contentsIn(tx, input.id);
        if (existing !== null) {
          // The same request sent again: fine if it describes the template that exists, a clash otherwise.
          if (existing.template.archived_at !== null || typed(existing) !== typed(contents)) {
            fail({ code: "id_in_use", id: input.id });
          }
          return;
        }
        await requireFreeIds(tx, contents);
        await tx.insertTemplate(template);
        await tx.replaceTemplateParts(template.id, contents.parts, contents.choices);
        await publish(tx, stamp, { type: "recipes.template.changed", subject: template.id, data: {} });
      });
      return read(context, input.id);
    },

    async updateTemplate(context, raw) {
      requirePermission(context, "recipes:write");
      const input = parseInput(UpdateTemplateInput, raw);
      await check(context, input.parts);
      await storage.transaction(async (tx) => {
        const existing = await requireIn(tx, input.id);
        const before = existing.template;
        if (before.archived_at !== null) {
          fail({ code: "template_archived", template_id: input.id });
        }
        const stamp = nextVersion(now(), before.updated_at);
        const contents: Contents = { template: { ...before, name: input.name, updated_at: stamp }, ...rowsFor(input.id, input.parts, stamp) };
        // The same contents again (a retry of a save that went through) change nothing and need no version.
        if (typed(existing) === typed(contents)) {
          return;
        }
        if (before.updated_at !== input.expected_updated_at) {
          fail({ code: "template_changed_since_read", template_id: input.id, current_updated_at: before.updated_at });
        }
        await requireFreeIds(tx, contents);
        // A row that stays keeps the time it was made.
        const partMade = new Map(existing.parts.map((row) => [row.id, row.created_at]));
        const choiceMade = new Map(existing.choices.map((row) => [choiceKey(row), row.created_at]));
        await tx.updateTemplate(contents.template);
        await tx.replaceTemplateParts(
          input.id,
          contents.parts.map((row) => ({ ...row, created_at: partMade.get(row.id) ?? stamp })),
          contents.choices.map((row) => ({ ...row, created_at: choiceMade.get(choiceKey(row)) ?? stamp })),
        );
        await publish(tx, stamp, { type: "recipes.template.changed", subject: input.id, data: {} });
      });
      return read(context, input.id);
    },

    async archiveTemplate(context, raw) {
      requirePermission(context, "recipes:write");
      const { id } = parseInput(TemplateIdInput, raw);
      await storage.transaction(async (tx) => {
        const { template } = await requireIn(tx, id);
        if (template.archived_at === null) {
          const stamp = nextVersion(now(), template.updated_at);
          await tx.updateTemplate({ ...template, archived_at: stamp, updated_at: stamp });
          await publish(tx, stamp, { type: "recipes.template.changed", subject: id, data: {} });
        }
      });
      return read(context, id);
    },

    async getTemplate(context, raw) {
      requirePermission(context, "recipes:read");
      const { id } = parseInput(TemplateIdInput, raw);
      return read(context, id);
    },

    async listTemplates(context) {
      requirePermission(context, "recipes:read");
      const stored = await standingTemplates(storage);
      const foods = await foodsById(catalog, context, stored.flatMap(foodsIn));
      const cooked = await storage.transaction(lastCookedIn);
      const byName = new Intl.Collator(context.locale);
      return stored
        .sort((a, b) => byName.compare(a.template.name, b.template.name) || (a.template.id < b.template.id ? -1 : 1))
        .map((contents) => viewOf(contents, foods, cooked));
    },
  };
}
