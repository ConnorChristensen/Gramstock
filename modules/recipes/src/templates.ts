// Templates (E12): what a meal is made of, saved whole. A template has no dish, so a save writes to this module
// only and can't make a loop. The catalog is asked about the foods first, outside the transaction; what is stored
// is then read, checked and written in one, so two saves of a template can't both pass the version check.
import type { FoodView } from "@gramstock/catalog-contract/inputs";
import type { Recipes } from "@gramstock/recipes-contract/api";
import type { CatalogForRecipes } from "@gramstock/recipes-contract/catalog-port";
import { CreateTemplateInput, TemplateIdInput, UpdateTemplateInput } from "@gramstock/recipes-contract/inputs";
import type { TemplatePartCommand, TemplateView } from "@gramstock/recipes-contract/inputs";
import { allowedFoods } from "@gramstock/recipes-contract/records";
import type { TemplateChoiceRecord, TemplatePartRecord, TemplateRecord, TemplateRowRecord } from "@gramstock/recipes-contract/records";
import type { RecipesStorage, RecipesTransaction } from "@gramstock/recipes-contract/storage";
import type { Grams } from "@gramstock/shared/amounts/gram";
import type { Timestamp } from "@gramstock/shared/dates";
import type { FoodId, RecipeTemplateId, RecipeTemplatePartId } from "@gramstock/shared/ids";
import type { RequestContext } from "@gramstock/shared/request-context";
import { foodsById, viaCatalog } from "./catalog-access.ts";
import type { PartToFill } from "./cookable-template.ts";
import { publish } from "./events.ts";
import { fail, nextVersion, parseInput, positiveGrams, requirePermission } from "./support.ts";

type Templates = Pick<Recipes, "createTemplate" | "updateTemplate" | "archiveTemplate" | "getTemplate" | "listTemplates">;

export interface TemplatesOptions {
  readonly storage: RecipesStorage;
  readonly catalog: CatalogForRecipes;
  readonly now: () => Timestamp;
}

/** A template with its parts by position, their rows by position and all their ticks. */
export interface Contents {
  readonly template: TemplateRecord;
  readonly parts: readonly TemplatePartRecord[];
  readonly rows: readonly TemplateRowRecord[];
  readonly choices: readonly TemplateChoiceRecord[];
}

/** The most foods one part may allow. */
const MAX_ALLOWED = 200;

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
    const rows = new Set<FoodId>();
    const foods = new Set<FoodId>();
    for (const row of part.rows) {
      if (rows.has(row.food_id)) {
        fail({ code: "food_twice_in_part", part_id: part.id, food_id: row.food_id });
      }
      rows.add(row.food_id);
    }
    for (const { food_id } of allowedFoods(part.rows)) {
      if (foods.has(food_id)) {
        fail({ code: "food_twice_in_part", part_id: part.id, food_id });
      }
      foods.add(food_id);
    }
    if (part.max_count !== null && part.max_count < part.min_count) {
      fail({ code: "invalid_input", field: `parts.${String(index)}.max_count`, reason: "below_minimum" });
    }
    if (foods.size < Math.max(1, part.min_count)) {
      fail({ code: "too_few_choices", part_id: part.id, min_count: part.min_count, choices: foods.size });
    }
    if (foods.size > MAX_ALLOWED) {
      fail({ code: "invalid_input", field: `parts.${String(index)}.rows`, reason: "too_many_foods" });
    }
  }
}

/** What is inside each of these categories, at any depth. */
async function insideOf(catalog: CatalogForRecipes, context: RequestContext, categories: Iterable<FoodId>): Promise<Map<FoodId, readonly FoodView[]>> {
  const inside = new Map<FoodId, readonly FoodView[]>();
  for (const id of new Set(categories)) {
    inside.set(id, await viaCatalog(() => catalog.descendants(context, { id })));
  }
  return inside;
}

/**
 * Every food must exist and be in the food list. Ticks are inside a category, a category that holds categories has at
 * least one, and no part allows a product both by itself and through a category.
 */
async function checkFoods(catalog: CatalogForRecipes, context: RequestContext, parts: readonly TemplatePartCommand[]): Promise<void> {
  const foods = await foodsById(catalog, context, parts.flatMap((part) => part.rows.flatMap((row) => [row.food_id, ...row.ticked])));
  const require = (id: FoodId): FoodView => {
    const view = foods.get(id) ?? fail({ code: "food_not_found", food_id: id });
    return view.food.archived_at === null ? view : fail({ code: "food_archived", food_id: id });
  };
  for (const part of parts) {
    for (const row of part.rows) {
      if (require(row.food_id).kind !== "category" && row.ticked.length > 0) {
        fail({ code: "not_a_category", food_id: row.food_id });
      }
      row.ticked.forEach(require);
    }
  }
  const categories = parts.flatMap((part) => [...part.rows.map((row) => row.food_id), ...allowedFoods(part.rows).map((food) => food.food_id)]).filter((id) => foods.get(id)?.kind === "category");
  const inside = await insideOf(catalog, context, categories);
  const within = (category: FoodId) => new Set((inside.get(category) ?? []).map((view) => view.food.id));
  for (const part of parts) {
    for (const row of part.rows) {
      const own = within(row.food_id);
      const outside = row.ticked.find((id) => !own.has(id));
      if (outside !== undefined) {
        fail({ code: "not_in_category", part_id: part.id, food_id: outside, category_id: row.food_id });
      }
      if (row.ticked.length === 0 && (inside.get(row.food_id) ?? []).some((view) => view.kind === "category" && view.food.archived_at === null)) {
        fail({ code: "nothing_ticked", part_id: part.id, category_id: row.food_id });
      }
    }
    const allowed = allowedFoods(part.rows).map((food) => food.food_id);
    const covered = new Set(allowed.flatMap((id) => [...within(id)]));
    const twice = allowed.find((id) => foods.get(id)?.kind === "product" && covered.has(id));
    if (twice !== undefined) {
      fail({ code: "food_twice_in_part", part_id: part.id, food_id: twice });
    }
  }
}

/** The records a save asks for. */
function rowsFor(id: RecipeTemplateId, sent: readonly TemplatePartCommand[], stamp: Timestamp): Pick<Contents, "parts" | "rows" | "choices"> {
  const times = { created_at: stamp, updated_at: stamp };
  return {
    parts: sent.map((part, position) => ({
      id: part.id,
      template_id: id,
      position,
      name: part.name,
      min_count: part.min_count,
      max_count: part.max_count,
      instructions: part.instructions,
      ...times,
    })),
    rows: sent.flatMap((part) => part.rows.map((row, position) => ({ part_id: part.id, food_id: row.food_id, position, amount_each: row.amount_each, ...times }))),
    choices: sent.flatMap((part) => part.rows.flatMap((row) => row.ticked.map((food_id) => ({ part_id: part.id, food_id, row_food_id: row.food_id, ...times })))),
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

/** A part's rows by position, each with its ticks. */
export function rowsOfPart({ rows, choices }: Pick<Contents, "rows" | "choices">, partId: RecipeTemplatePartId): (TemplateRowRecord & { ticked: FoodId[] })[] {
  const ticks = groupBy(choices.filter((choice) => choice.part_id === partId), (choice) => choice.row_food_id);
  return rows.filter((row) => row.part_id === partId).map((row) => ({ ...row, ticked: (ticks.get(row.food_id) ?? []).map((choice) => choice.food_id) }));
}

/** The foods a part allows, each with one person's amount. */
export function allowedIn(contents: Pick<Contents, "rows" | "choices">, partId: RecipeTemplatePartId) {
  return allowedFoods(rowsOfPart(contents, partId));
}

/** Every template that isn't deleted. */
export function standingTemplates(storage: RecipesStorage): Promise<Contents[]> {
  return storage.transaction(async (tx) => {
    const parts = groupBy(await tx.listTemplateParts(null), (part) => part.template_id);
    const rows = groupBy(await tx.listTemplateRows(null), (row) => row.part_id);
    const choices = groupBy(await tx.listTemplateChoices(null), (choice) => choice.part_id);
    return (await tx.listTemplates())
      .filter((template) => template.archived_at === null)
      .map((template): Contents => {
        const own = parts.get(template.id) ?? [];
        return { template, parts: own, rows: own.flatMap((part) => rows.get(part.id) ?? []), choices: own.flatMap((part) => choices.get(part.id) ?? []) };
      });
  });
}

function choiceKey(row: { part_id: RecipeTemplatePartId; food_id: FoodId }): string {
  return `${row.part_id} ${row.food_id}`;
}

/** What the person typed, as text, to tell whether a repeated or unchanged save would change anything. Ticks have no order. */
function typed({ template, parts, rows, choices }: Contents): string {
  return JSON.stringify([
    template.name,
    template.type,
    parts.map((part) => [part.id, part.name, part.min_count, part.max_count, part.instructions]),
    parts.map((part) => rows.filter((row) => row.part_id === part.id).map((row) => [row.food_id, row.amount_each])),
    choices.map((choice) => `${choiceKey(choice)} ${choice.row_food_id}`).sort(),
  ]);
}

/** Every food a template names: its rows and its ticks. */
export function foodsIn({ rows, choices }: Pick<Contents, "rows" | "choices">): FoodId[] {
  return [...new Set([...rows.map((row) => row.food_id), ...choices.map((choice) => choice.food_id)])];
}

/** The templates as read, with what has become of their foods since they were saved. */
async function viewsOf(catalog: CatalogForRecipes, context: RequestContext, stored: readonly Contents[], cooked: ReadonlyMap<RecipeTemplateId, Timestamp>): Promise<TemplateView[]> {
  const foods = await foodsById(catalog, context, stored.flatMap(foodsIn));
  const standing = (id: FoodId) => foods.get(id)?.food.archived_at === null;
  const inside = await insideOf(catalog, context, stored.flatMap(({ choices }) => choices.map((choice) => choice.row_food_id)).filter(standing));
  const held = new Map([...inside].map(([category, views]) => [category, new Set(views.map((view) => view.food.id))]));
  return stored.map((contents) => ({
    template: contents.template,
    parts: contents.parts.map((part) => ({ ...part, rows: rowsOfPart(contents, part.id) })),
    deleted_food_ids: foodsIn(contents).filter((id) => !standing(id)),
    moved_foods: contents.choices
      .filter((choice) => standing(choice.food_id) && held.get(choice.row_food_id)?.has(choice.food_id) === false)
      .map(({ part_id, food_id }) => ({ part_id, food_id })),
    last_cooked_at: cooked.get(contents.template.id) ?? null,
  }));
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
  return template === null ? null : { template, parts: await tx.listTemplateParts(id), rows: await tx.listTemplateRows(id), choices: await tx.listTemplateChoices(id) };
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

/** One person's amount this many times, which has to be one that can be held. */
export function timesEach(each: number, times: number): Grams {
  // A whole number times one with 3 decimals has no more than 3 itself, but the multiplication can leave a trace.
  return positiveGrams(Number((each * times).toFixed(3)), "times");
}

/**
 * E8: the parts a bowl can't do without, each to its minimum, with one person's amount of each food, or that many times
 * it. `keep` leaves out the foods that aren't offered.
 */
export function partsToFill(contents: Contents, times = 1, keep: (food: FoodId) => boolean = () => true): PartToFill[] {
  return contents.parts
    .filter((part) => part.min_count > 0)
    .map((part) => ({
      id: part.id,
      picks: part.min_count,
      choices: allowedIn(contents, part.id).flatMap(({ food_id, amount_each }) => (keep(food_id) ? [{ food: food_id, amount: timesEach(amount_each, times) }] : [])),
    }));
}

export function createTemplates({ storage, catalog, now }: TemplatesOptions): Templates {
  async function read(context: RequestContext, id: RecipeTemplateId): Promise<TemplateView> {
    const { contents, cooked } = await storage.transaction(async (tx) => ({ contents: await requireIn(tx, id), cooked: await lastCookedIn(tx) }));
    const [view] = await viewsOf(catalog, context, [contents], cooked);
    return view ?? fail({ code: "template_not_found", template_id: id });
  }

  /** Refuses parts that can't be saved, by themselves or because of their foods. */
  async function check(context: RequestContext, parts: readonly TemplatePartCommand[]): Promise<void> {
    checkParts(parts);
    await checkFoods(catalog, context, parts);
  }

  return {
    async createTemplate(context, raw) {
      requirePermission(context, "recipes:write");
      const input = parseInput(CreateTemplateInput, raw);
      await check(context, input.parts);
      await storage.transaction(async (tx) => {
        const stamp = now();
        const template: TemplateRecord = { id: input.id, name: input.name, type: input.type, archived_at: null, created_at: stamp, updated_at: stamp };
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
        await tx.replaceTemplateParts(template.id, contents.parts, contents.rows, contents.choices);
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
        const contents: Contents = { template: { ...before, name: input.name, type: input.type, updated_at: stamp }, ...rowsFor(input.id, input.parts, stamp) };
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
        const rowMade = new Map(existing.rows.map((row) => [choiceKey(row), row.created_at]));
        const choiceMade = new Map(existing.choices.map((row) => [choiceKey(row), row.created_at]));
        await tx.updateTemplate(contents.template);
        await tx.replaceTemplateParts(
          input.id,
          contents.parts.map((row) => ({ ...row, created_at: partMade.get(row.id) ?? stamp })),
          contents.rows.map((row) => ({ ...row, created_at: rowMade.get(choiceKey(row)) ?? stamp })),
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
      const cooked = await storage.transaction(lastCookedIn);
      const byName = new Intl.Collator(context.locale);
      const sorted = stored.toSorted((a, b) => byName.compare(a.template.name, b.template.name) || (a.template.id < b.template.id ? -1 : 1));
      return viewsOf(catalog, context, sorted, cooked);
    },
  };
}
