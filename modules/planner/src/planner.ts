// The planner module's rules (docs/features/f-week-planner): meal slots, the meals on the plan with who eats how
// much, and the week they make. It works without nutrition: the grams are typed or a person's usual portion.
//
// Other modules are asked through their contracts and never inside a planner transaction: identity for who is in
// the household, catalog for foods, and recipes (when installed) for recipes and the stock check (F9).
import type { z } from "zod";
import type { Planner } from "@gramstock/planner-contract/api";
import { AddEntryInput, CorrectEntryInput, CookedAsInput, CookedMealInput, EatenMealInput, EntryIdInput, GetWeekInput, ListBatchesInput, MealPlace, PreviewPortionsInput, SetUpInput, SetUsualPortionInput, SuggestBowlInput, UpdateEntryInput, UpdateSettingsInput, UpdateSlotsInput } from "@gramstock/planner-contract/inputs";
import type { BatchOption, Meal, MealLabel, PortionPreview, SettledPortion, SlotsView, UsualPortion } from "@gramstock/planner-contract/inputs";
import type { CatalogForPlanner, IdentityForPlanner, NutritionForPlanner, RecipesForPlanner } from "@gramstock/planner-contract/ports";
import { SlotName } from "@gramstock/planner-contract/records";
import type { DishRecord, EntryRecord, PortionRecord, SlotRecord } from "@gramstock/planner-contract/records";
import type { PlannerStorage, PlannerTransaction } from "@gramstock/planner-contract/storage";
import { RecipesFailure } from "@gramstock/recipes-contract/errors";
import { Grams } from "@gramstock/shared/amounts/gram";
import { toNumber } from "@gramstock/shared/amounts/shared";
import { addDays, localDateOf, timestampFromMillis, timestampToMillis } from "@gramstock/shared/dates";
import type { LocalDate, Timestamp } from "@gramstock/shared/dates";
import { EVENT_RETENTION_DAYS, ListEventsInput } from "@gramstock/shared/events";
import { MealSlotId, newId, PlanDishId } from "@gramstock/shared/ids";
import type { FoodId, PersonId, PlanEntryId, RecipeId } from "@gramstock/shared/ids";
import { personOf } from "@gramstock/shared/request-context";
import type { RequestContext } from "@gramstock/shared/request-context";
import { weekStartOf } from "./dates.ts";
import { dayOperations } from "./days.ts";
import { defaultSlotNames, usualWeekStart } from "./defaults.ts";
import { eventOf, publish } from "./events.ts";
import { withAutomatic } from "./automatic.ts";
import { firstLacking, previewDays } from "./preview.ts";
import type { Previewed } from "./preview.ts";
import { weekNutrition } from "./week-nutrition.ts";
import { batchOf, canBeSized, eatenOf, compareMeals, dishesOf, isDone, portionsOf, readPlan } from "./plan.ts";
import type { Plan } from "./plan.ts";
import { sharesOf } from "./shares.ts";
import { endSkips, skipOperations } from "./skips.ts";
import { slotShareOperations } from "./slot-shares.ts";
import { amountOf, fail, nextVersion, parseInput, requireOwner, requirePermission } from "./support.ts";

export interface PlannerOptions {
  readonly storage: PlannerStorage;
  readonly catalog: CatalogForPlanner;
  readonly identity: IdentityForPlanner;
  /** Without it only foods can be planned, and nothing is checked against stock. */
  readonly recipes?: RecipesForPlanner;
  /** Without it the plan has no nutrition. */
  readonly nutrition?: NutritionForPlanner;
  /** The clock; tests pass a fixed one. */
  readonly now?: () => Timestamp;
}

/** The planner module, plus what only the host calls. */
export interface PlannerModule extends Planner {
  /** Makes the meal slots and the week start if the plan has none yet. Never changes what is. */
  setUp(input: SetUpInput): Promise<void>;
  /** Deletes the events older than 30 days; returns how many. */
  pruneEvents(): Promise<number>;
}

/** The most meals one stock check looks at. */
const MOST_CHECKED = 500;

/** How far back a planned batch can be eaten from. */
const BATCH_DAYS = 7;

function systemNow(): Timestamp {
  return timestampFromMillis(Date.now());
}

/** The slots not removed, and the version they are saved against: it moves when any of them changes, removed ones too. */
function slotsView(rows: readonly SlotRecord[]): SlotsView {
  const [first, ...rest] = rows.map((row) => row.updated_at);
  if (first === undefined) {
    return fail({ code: "not_set_up" });
  }
  return {
    slots: rows.filter((row) => row.archived_at === null).sort((a, b) => a.position - b.position),
    updated_at: rest.reduce((latest, stamp) => (stamp > latest ? stamp : latest), first),
  };
}

/** What makes two saves of a meal the same. */
function fingerprint(portions: readonly Pick<PortionRecord, "person_id" | "grams" | "origin">[]): string {
  return JSON.stringify(portions.map((row) => [row.person_id, row.grams, row.origin]).sort(([a], [b]) => String(a).localeCompare(String(b))));
}

export function createPlanner(options: PlannerOptions): PlannerModule {
  const { storage, catalog, identity, recipes, nutrition } = options;
  const now = options.now ?? systemNow;

  const todayOf = (context: RequestContext): LocalDate => localDateOf(now(), context.time_zone);

  async function settingsOf(tx: PlannerTransaction) {
    return (await tx.getSettings()) ?? fail({ code: "not_set_up" });
  }

  /** Everyone, and which of them were removed. */
  async function peopleOf(context: RequestContext) {
    const all = await identity.listPeople(context, { include_removed: true });
    return {
      current: all.filter((person) => person.archived_at === null).map((person) => person.id),
      removed: new Set(all.filter((person) => person.archived_at !== null).map((person) => person.id)),
    };
  }

  async function foodsOf(context: RequestContext, ids: readonly FoodId[]) {
    const unique = [...new Set(ids)];
    const views = unique.length === 0 ? [] : await catalog.getFoods(context, { ids: unique });
    return new Map(views.map((view) => [view.food.id, view]));
  }

  /** The names of these recipes and foods, and whether each is still there. */
  async function labelsOf(context: RequestContext, recipeIds: readonly RecipeId[], foodIds: readonly FoodId[]) {
    const byRecipe = new Map<RecipeId, MealLabel>();
    const unconverted = new Set<RecipeId>();
    const unverified = new Set<RecipeId>();
    for (const id of new Set(recipeIds)) {
      const view = recipes === undefined ? undefined : await recipes.getRecipe(context, { id });
      if (view?.recipe.unconverted === true) {
        unconverted.add(id);
      }
      if (view?.recipe.unverified === true) {
        unverified.add(id);
      }
      byRecipe.set(id, { name: view?.recipe.name ?? "", brand: null, package_size: null, measure: "g", deleted: view === undefined || view.recipe.archived_at !== null });
    }
    const views = await foodsOf(context, foodIds);
    const byFood = new Map<FoodId, MealLabel>(
      foodIds.map((id) => {
        const view = views.get(id);
        const product = view?.kind === "product" ? view.product : null;
        return [id, { name: view?.food.name ?? "", brand: product?.brand ?? null, package_size: product?.package_size ?? null, measure: view?.food.measure ?? "g", deleted: view === undefined || view.food.archived_at !== null }];
      }),
    );
    return { byRecipe, byFood, unconverted, unverified };
  }

  /** F2: the portions of a save, each for someone in the household and above 0. */
  function portionsFrom(input: z.output<typeof UpdateEntryInput>["portions"], current: readonly PersonId[]) {
    return input.map((row, index) => {
      if (!current.includes(row.person_id)) {
        fail({ code: "person_not_found", person_id: row.person_id });
      }
      return { person_id: row.person_id, grams: amountOf(row.grams, `portions.${String(index)}.grams`), origin: row.origin };
    });
  }

  /** The plan with its automatic portions as they come to now (F3). */
  async function sized(context: RequestContext, plan: Plan, from: LocalDate, to: LocalDate, removed: ReadonlySet<PersonId>) {
    return withAutomatic({ storage, nutrition, today: todayOf(context), removed }, context, plan, from, to);
  }

  /** F9: what each of these meals still has to take from stock, in the order they are eaten; those done, or eaten from a batch, take nothing. */
  function toTake(plan: Plan, entries: readonly EntryRecord[], today: LocalDate, removed: ReadonlySet<PersonId>) {
    const upcoming = entries
      .filter((entry) => entry.date >= today && entry.kind !== "from_batch" && !isDone(plan, entry))
      .sort((a, b) => compareMeals(plan, a, b));
    return upcoming.flatMap((entry): Parameters<RecipesForPlanner["checkMeals"]>[1]["meals"] => {
      if (entry.food_id !== null) {
        const amount = portionsOf(plan, entry, today, removed).reduce((sum, portion) => sum + portion.grams, 0);
        return amount === 0 ? [] : [{ id: entry.id, what: { kind: "food", food_id: entry.food_id, amount: toNumber(Grams.parse(amount)) } }];
      }
      const [dish] = dishesOf(plan, entry.id);
      const batch = dish === undefined ? 0 : batchOf(plan, dish, today, removed);
      return dish === undefined || batch === 0 ? [] : [{ id: entry.id, what: { kind: "recipe", recipe_id: dish.recipe_id, target_g: toNumber(Grams.parse(batch)) } }];
    });
  }

  /** F9: what stock can't cover for each meal still to come, from today. */
  async function missingByMeal(context: RequestContext, plan: Plan, today: LocalDate, removed: ReadonlySet<PersonId>, wanted: ReadonlySet<string>) {
    const meals = toTake(plan, [...plan.entries.values()], today, removed);
    const found = recipes === undefined || meals.length === 0 ? null : await recipes.checkMeals(context, { meals: meals.slice(0, MOST_CHECKED) });
    const rows = (found ?? []).filter((row) => wanted.has(row.id) && row.missing !== null);
    const names = await foodsOf(context, rows.flatMap((row) => row.missing ?? []));
    return new Map(rows.map((row) => [row.id, (row.missing ?? []).map((food_id) => ({ food_id, name: names.get(food_id)?.food.name ?? "" }))]));
  }

  /**
   * F14: refuses a day on the wrong side of today, a slot that isn't there and anyone not in the household. Returns the
   * slot, and who was removed from the household.
   */
  async function placeOf(context: RequestContext, place: z.output<typeof MealPlace>, days: "to_come" | "gone_by" = "to_come") {
    if (days === "to_come" && place.date < todayOf(context)) {
      fail({ code: "day_past" });
    }
    if (days === "gone_by" && place.date >= todayOf(context)) {
      fail({ code: "day_not_past" });
    }
    const { current, removed } = await peopleOf(context);
    const unknown = place.people.find((id) => !current.includes(id));
    if (unknown !== undefined) {
      fail({ code: "person_not_found", person_id: unknown });
    }
    const slots = await storage.transaction((tx) => tx.listSlots());
    const slot = slots.find((row) => row.id === place.slot_id && row.archived_at === null) ?? fail({ code: "slot_not_found", slot_id: place.slot_id });
    return { slot, removed };
  }

  /** What the meal being previewed serves, and whether its portions can be automatic (F3). */
  async function previewOf(context: RequestContext, input: z.output<typeof PreviewPortionsInput>, plan: Plan): Promise<Pick<Previewed, "served" | "sizable">> {
    const { what } = input;
    const existing = plan.entries.get(input.entry_id);
    const open = input.date >= todayOf(context) && (existing === undefined || canBeSized(plan, existing));
    if (what.kind === "food") {
      return { served: { kind: "food", food_id: what.food_id }, sizable: false };
    }
    if (what.kind === "cook") {
      return { served: { kind: "recipe", recipe_id: what.recipe_id }, sizable: open };
    }
    if (what.kind === "from_batch") {
      const dish = (await storage.transaction((tx) => tx.getDish(what.batch_dish_id))) ?? fail({ code: "batch_not_found", dish_id: what.batch_dish_id });
      return dish.cook_id === null
        ? { served: { kind: "recipe", recipe_id: dish.recipe_id }, sizable: open }
        : { served: { kind: "cook", cook_id: dish.cook_id, recipe_id: dish.recipe_id }, sizable: false };
    }
    const { kind: _, ...bowl } = what;
    if (recipes === undefined) {
      return fail({ code: "recipes_refused", refusal: { code: "template_not_found", template_id: bowl.template_id } });
    }
    try {
      const made = await recipes.prepareBowl(context, { ...bowl, date: input.date, people: Math.max(1, input.portions.length) });
      const people = Math.max(1, input.portions.length);
      return { served: { kind: "lines", lines: made.ingredients.map(({ food_id, amount }) => ({ food_id, amount })), finished_g: made.portion_g * people }, sizable: open };
    } catch (error) {
      if (error instanceof RecipesFailure) {
        return fail({ code: "recipes_refused", refusal: error.error });
      }
      throw error;
    }
  }

  /** Who ate, checked: each in the household, or already of this meal, with an amount above 0. */
  async function eatenFrom(context: RequestContext, rows: z.output<typeof CookedMealInput>["eaten"], before: readonly PortionRecord[]) {
    const { current } = await peopleOf(context);
    return rows.map((row, index) => {
      if (!current.includes(row.person_id) && !before.some((old) => old.person_id === row.person_id)) {
        fail({ code: "person_not_found", person_id: row.person_id });
      }
      return { person_id: row.person_id, grams: amountOf(row.grams, `eaten.${String(index)}.grams`) };
    });
  }

  /** A `cook` entry's one dish, refused unless it cooks this recipe and isn't cooked as something else. */
  async function dishToCook(tx: PlannerTransaction, input: z.output<typeof CookedMealInput>) {
    const entry = (await tx.getEntry(input.entry_id)) ?? fail({ code: "entry_not_found", entry_id: input.entry_id });
    const [dish] = await tx.listDishes([entry.id]);
    if (dish === undefined || dish.recipe_id !== input.recipe_id) {
      return fail({ code: "wrong_meal", entry_id: entry.id });
    }
    if (dish.cook_id !== null && dish.cook_id !== input.cook_id) {
      fail({ code: "entry_done", entry_id: entry.id });
    }
    return { entry, dish };
  }

  /** The portions of a meal as they count now: those of removed people are left out of one still to come (A2). */
  async function effectivePortions(tx: PlannerTransaction, context: RequestContext, entry: EntryRecord, removed: ReadonlySet<PersonId>) {
    return portionsOf(await readPlan(tx, entry.date, entry.date), entry, todayOf(context), removed);
  }

  /** F1 and F10a: a new meal, on a day from today on, or on one gone by. */
  async function add(context: RequestContext, raw: unknown, days: "to_come" | "gone_by"): Promise<void> {
    requirePermission(context, "planner:write");
    const input = parseInput(AddEntryInput, raw);
    const { what } = input;
    const extra = what.kind === "cook" ? amountOf(what.extra_g, "what.extra_g", true) : null;
    // F10a: nothing is worked out for a day gone by, so what was to be is as typed.
    const asked = input.portions.map((row) => (days === "gone_by" && row.origin === "auto" ? { ...row, origin: "manual" as const } : row));

    /** The same request again changes nothing; the ID on something else is refused. */
    async function alreadyThere(tx: PlannerTransaction): Promise<boolean> {
      const entry = await tx.getEntry(input.id);
      if (entry === null) {
        return false;
      }
      const [dish] = await tx.listDishes([entry.id]);
      const same =
        entry.date === input.date &&
        entry.slot_id === input.slot_id &&
        entry.kind === what.kind &&
        (what.kind !== "cook" || (dish?.recipe_id === what.recipe_id && dish.extra_g === extra)) &&
        (what.kind !== "from_batch" || entry.batch_dish_id === what.batch_dish_id) &&
        (what.kind !== "food" || entry.food_id === what.food_id) &&
        fingerprint(await tx.listPortions([entry.id])) === fingerprint(asked.map((row, index) => ({ ...row, grams: amountOf(row.grams, `portions.${String(index)}.grams`) })));
      return same ? true : fail({ code: "id_in_use", id: input.id });
    }

    if (await storage.transaction(alreadyThere)) {
      return;
    }
    if (days === "to_come" && input.date < todayOf(context)) {
      fail({ code: "day_past" });
    }
    if (days === "gone_by" && input.date >= todayOf(context)) {
      fail({ code: "day_not_past" });
    }
    const portions = portionsFrom(asked, (await peopleOf(context)).current);
    if (what.kind === "cook") {
      const view = recipes === undefined ? undefined : await recipes.getRecipe(context, { id: what.recipe_id });
      if (view === undefined || view.recipe.archived_at !== null) {
        fail({ code: "recipe_not_found", recipe_id: what.recipe_id });
      }
    }
    if (what.kind === "food") {
      const food = (await foodsOf(context, [what.food_id])).get(what.food_id);
      if (food === undefined || food.food.archived_at !== null) {
        fail({ code: "food_not_found", food_id: what.food_id });
      }
    }
    await storage.transaction(async (tx) => {
      if (await alreadyThere(tx)) {
        return;
      }
      const slots = await tx.listSlots();
      const slot = slots.find((row) => row.id === input.slot_id && row.archived_at === null) ?? fail({ code: "slot_not_found", slot_id: input.slot_id });
      if (what.kind === "from_batch") {
        const dish = (await tx.getDish(what.batch_dish_id)) ?? fail({ code: "batch_not_found", dish_id: what.batch_dish_id });
        const source = (await tx.getEntry(dish.entry_id)) ?? fail({ code: "batch_not_found", dish_id: dish.id });
        const row = slots.find((candidate) => candidate.id === source.slot_id)?.position ?? 0;
        if (source.date > input.date || (source.date === input.date && row >= slot.position)) {
          fail({ code: "batch_not_earlier", dish_id: dish.id });
        }
      }
      const stamp = now();
      const stamps = { created_at: stamp, updated_at: stamp };
      const there = (await tx.listEntries(input.date, input.date)).filter((entry) => entry.slot_id === input.slot_id);
      await tx.insertEntry({
        id: input.id,
        date: input.date,
        slot_id: input.slot_id,
        position: there.reduce((next, entry) => Math.max(next, entry.position + 1), 0),
        kind: what.kind,
        batch_dish_id: what.kind === "from_batch" ? what.batch_dish_id : null,
        food_id: what.kind === "food" ? what.food_id : null,
        done_at: null,
        eaten_id: null,
        ...stamps,
      });
      let dish_id: PlanDishId | null = null;
      if (what.kind === "cook") {
        dish_id = newId(PlanDishId);
        await tx.insertDish({ id: dish_id, entry_id: input.id, recipe_id: what.recipe_id, extra_g: extra ?? Grams.parse(0), cook_id: null, ...stamps });
      }
      await tx.setPortions(input.id, portions.map((row) => ({ ...row, plate_weighed: false, entry_id: input.id, dish_id, ...stamps })));
      await endSkips(tx, input.date, input.slot_id, portions.map((row) => row.person_id));
      await publish(tx, stamp, { type: "planner.day.changed", subject: input.date, data: {} });
    });
  }

  /** F1 and F10a: takes a meal off the plan. A day gone by is corrected, cooked or not; stock keeps what was taken. */
  async function remove(id: PlanEntryId, days: "to_come" | "gone_by", today: LocalDate): Promise<void> {
    await storage.transaction(async (tx) => {
      const entry = await tx.getEntry(id);
      if (entry === null) {
        return;
      }
      const dishes = await tx.listDishes([entry.id]);
      if (days === "to_come" && entry.date < today) {
        fail({ code: "day_past" });
      }
      if (days === "gone_by" && entry.date >= today) {
        fail({ code: "day_not_past" });
      }
      if (days === "to_come" && (entry.done_at !== null || dishes.some((dish) => dish.cook_id !== null))) {
        fail({ code: "entry_done", entry_id: entry.id });
      }
      const eaters = await tx.listEntriesEating(dishes.map((dish) => dish.id));
      if (eaters.length > 0) {
        fail({ code: "batch_in_use", entry_ids: eaters.map((eater) => eater.id) });
      }
      await tx.deleteEntry(entry.id);
      await publish(tx, now(), { type: "planner.day.changed", subject: entry.date, data: {} });
    });
  }

  return {
    ...slotShareOperations({ storage, nutrition, now }),
    ...skipOperations({ storage, now, currentPeople: async (context) => (await peopleOf(context)).current }),
    ...dayOperations({ storage, identity, nutrition, now, todayOf }),

    async setUp(raw) {
      const input = parseInput(SetUpInput, raw);
      await storage.transaction(async (tx) => {
        if ((await tx.getSettings()) !== null) {
          return;
        }
        const stamp = now();
        await tx.insertSettings({ week_start: usualWeekStart(input.country), created_at: stamp, updated_at: stamp });
        for (const [position, name] of defaultSlotNames(input.locale).entries()) {
          await tx.insertSlot({ id: newId(MealSlotId), name: SlotName.parse(name), position, archived_at: null, created_at: stamp, updated_at: stamp });
        }
        await publish(tx, stamp, { type: "planner.settings.changed", subject: "household", data: {} });
      });
    },

    async getSlots(context) {
      requirePermission(context, "planner:read");
      return slotsView(await storage.transaction((tx) => tx.listSlots()));
    },

    async updateSlots(context, raw) {
      requirePermission(context, "planner:write");
      requireOwner(context);
      const input = parseInput(UpdateSlotsInput, raw);
      return storage.transaction(async (tx) => {
        const rows = await tx.listSlots();
        const before = slotsView(rows);
        const asText = (slots: readonly Pick<SlotRecord, "id" | "name">[]): string => JSON.stringify(slots.map((slot) => [slot.id, slot.name]));
        // The same again (a retry of a save that went through) changes nothing and needs no version.
        if (asText(before.slots) === asText(input.slots)) {
          return before;
        }
        if (before.updated_at !== input.expected_updated_at) {
          fail({ code: "changed_since_read", current_updated_at: before.updated_at });
        }
        const stamp = now();
        const version = nextVersion(stamp, before.updated_at);
        for (const [position, { id, name }] of input.slots.entries()) {
          const row = rows.find((slot) => slot.id === id);
          if (row === undefined) {
            await tx.insertSlot({ id, name, position, archived_at: null, created_at: stamp, updated_at: version });
          } else if (row.name !== name || row.position !== position || row.archived_at !== null) {
            await tx.updateSlot({ ...row, name, position, archived_at: null, updated_at: version });
          }
        }
        const kept = new Set(input.slots.map((slot) => slot.id));
        for (const row of before.slots.filter((slot) => !kept.has(slot.id))) {
          await tx.updateSlot({ ...row, archived_at: stamp, updated_at: version });
        }
        await publish(tx, stamp, { type: "planner.settings.changed", subject: "household", data: {} });
        return slotsView(await tx.listSlots());
      });
    },

    async getSettings(context) {
      requirePermission(context, "planner:read");
      const row = await storage.transaction(settingsOf);
      return { week_start: row.week_start, updated_at: row.updated_at };
    },

    async updateSettings(context, raw) {
      requirePermission(context, "planner:write");
      requireOwner(context);
      const input = parseInput(UpdateSettingsInput, raw);
      return storage.transaction(async (tx) => {
        const existing = await settingsOf(tx);
        if (existing.week_start === input.week_start) {
          return { week_start: existing.week_start, updated_at: existing.updated_at };
        }
        if (existing.updated_at !== input.expected_updated_at) {
          fail({ code: "changed_since_read", current_updated_at: existing.updated_at });
        }
        const stamp = now();
        const row = { ...existing, week_start: input.week_start, updated_at: nextVersion(stamp, existing.updated_at) };
        await tx.updateSettings(row);
        await publish(tx, stamp, { type: "planner.settings.changed", subject: "household", data: {} });
        return { week_start: row.week_start, updated_at: row.updated_at };
      });
    },

    async listUsualPortions(context) {
      requirePermission(context, "planner:read");
      const { current } = await peopleOf(context);
      const rows = await storage.transaction((tx) => tx.listPersonSettings());
      return current.map((person_id): UsualPortion => {
        const row = rows.find((candidate) => candidate.person_id === person_id);
        return { person_id, grams: row?.default_portion_g ?? null, updated_at: row?.updated_at ?? null };
      });
    },

    async setUsualPortion(context, raw) {
      requirePermission(context, "planner:write");
      requireOwner(context);
      const input = parseInput(SetUsualPortionInput, raw);
      const grams = input.grams === null ? null : amountOf(input.grams, "grams");
      if (!(await peopleOf(context)).current.includes(input.person_id)) {
        fail({ code: "person_not_found", person_id: input.person_id });
      }
      return storage.transaction(async (tx) => {
        const existing = (await tx.listPersonSettings()).find((row) => row.person_id === input.person_id);
        const before: UsualPortion = { person_id: input.person_id, grams: existing?.default_portion_g ?? null, updated_at: existing?.updated_at ?? null };
        if (before.grams === grams) {
          return before;
        }
        if (before.updated_at !== input.expected_updated_at) {
          fail({ code: "changed_since_read", current_updated_at: before.updated_at });
        }
        const stamp = now();
        const updated_at = existing === undefined ? stamp : nextVersion(stamp, existing.updated_at);
        await tx.putPersonSettings({ person_id: input.person_id, default_portion_g: grams, created_at: existing?.created_at ?? stamp, updated_at });
        await publish(tx, stamp, { type: "planner.settings.changed", subject: "household", data: {} });
        return { person_id: input.person_id, grams, updated_at };
      });
    },

    async getWeek(context, raw) {
      requirePermission(context, "planner:read");
      const input = parseInput(GetWeekInput, raw);
      const today = todayOf(context);
      const settings = await storage.transaction(settingsOf);
      const start = weekStartOf(input.date ?? today, settings.week_start);
      const end = addDays(start, 6);
      // A later week's check needs the meals from today on, as they use the stock first (F9).
      const from = today < start ? today : start;
      const stored = await storage.transaction((tx) => readPlan(tx, from, end));
      const { removed } = await peopleOf(context);
      const plan = await sized(context, stored, from, end, removed);
      const shown = [...plan.entries.values()].filter((entry) => entry.date >= start && entry.date <= end).sort((a, b) => compareMeals(plan, a, b));
      const sourceOf = (entry: EntryRecord): DishRecord | undefined => (entry.batch_dish_id === null ? dishesOf(plan, entry.id)[0] : plan.dishes.get(entry.batch_dish_id));
      const { byRecipe, byFood, unconverted, unverified } = await labelsOf(
        context,
        shown.flatMap((entry) => sourceOf(entry)?.recipe_id ?? []),
        shown.flatMap((entry) => entry.food_id ?? []),
      );
      const missing = await missingByMeal(context, plan, today, removed, new Set(shown.map((entry) => entry.id)));
      const meals = shown.map((entry): Meal => {
        const dish = sourceOf(entry);
        const label = (entry.food_id === null ? (dish === undefined ? undefined : byRecipe.get(dish.recipe_id)) : byFood.get(entry.food_id)) ?? { name: "", brand: null, package_size: null, measure: "g" as const, deleted: true };
        const cooks = entry.kind === "cook" && dish !== undefined;
        return {
          id: entry.id,
          date: entry.date,
          slot_id: entry.slot_id,
          position: entry.position,
          kind: entry.kind,
          label,
          recipe_id: dish?.recipe_id ?? null,
          dish_id: dish?.id ?? null,
          batch_date: entry.kind === "from_batch" && dish !== undefined ? (plan.entries.get(dish.entry_id)?.date ?? null) : null,
          food_id: entry.food_id,
          extra_g: cooks ? dish.extra_g : null,
          batch_g: cooks ? batchOf(plan, dish, today, removed) : null,
          later_g: cooks ? eatenOf(plan, dish, today, removed).later : null,
          done: isDone(plan, entry),
          cook_id: dish?.cook_id ?? null,
          portions: portionsOf(plan, entry, today, removed).map(({ person_id, grams, origin }) => ({ person_id, grams, origin })),
          missing: missing.get(entry.id) ?? null,
          unconverted: cooks && unconverted.has(dish.recipe_id),
          unverified: cooks && unverified.has(dish.recipe_id),
          updated_at: entry.updated_at,
        };
      });
      const used = new Set(meals.map((meal) => meal.slot_id));
      const slots = [...plan.slots.values()].filter((slot) => slot.archived_at === null || used.has(slot.id)).sort((a, b) => a.position - b.position || (a.id < b.id ? -1 : 1));
      // A2, F2a: a skip in a removed slot, or of a removed person from today on, counts for nothing.
      const skips = plan.skips
        .filter((skip) => skip.date >= start && skip.date <= end && plan.slots.get(skip.slot_id)?.archived_at === null && !(skip.date >= today && removed.has(skip.person_id)))
        .map(({ date, slot_id, person_id }) => ({ date, slot_id, person_id }));
      return { start, end, today, slots, meals, skips };
    },

    async getWeekNutrition(context, raw) {
      requirePermission(context, "planner:read");
      const input = parseInput(GetWeekInput, raw);
      const today = todayOf(context);
      const settings = await storage.transaction(settingsOf);
      const start = weekStartOf(input.date ?? today, settings.week_start);
      const tracking = nutrition === undefined ? [] : (await nutrition.listTracking(context)).person_ids;
      if (nutrition === undefined || !tracking.includes(personOf(context))) {
        return fail({ code: "nutrition_off" });
      }
      const end = addDays(start, 6);
      const stored = await storage.transaction((tx) => readPlan(tx, start, end));
      const { removed } = await peopleOf(context);
      const plan = await sized(context, stored, start, end, removed);
      const view = await weekNutrition(context, { nutrition, plan, start, today, removed, tracking });
      const ids = view.named;
      const { byFood } = await labelsOf(context, [], ids);
      return { ...view.week, end, foods: ids.flatMap((food_id) => {
        const found = byFood.get(food_id);
        // F10: a food the saved days name is shown by what it was called then.
        const saved = view.savedNames.get(food_id);
        const label = found === undefined || saved === undefined ? found : { ...found, name: saved };
        return label === undefined ? [] : [{ food_id, label }];
      }) };
    },

    async listBatches(context, raw) {
      requirePermission(context, "planner:read");
      const input = parseInput(ListBatchesInput, raw);
      const from = addDays(input.date, -BATCH_DAYS);
      const stored = await storage.transaction((tx) => readPlan(tx, from, input.date));
      const { removed } = await peopleOf(context);
      const plan = await sized(context, stored, from, input.date, removed);
      const row = plan.slots.get(input.slot_id)?.position ?? fail({ code: "slot_not_found", slot_id: input.slot_id });
      const sources = [...plan.entries.values()]
        .filter((entry) => entry.kind === "cook" && (entry.date < input.date || (entry.date === input.date && (plan.slots.get(entry.slot_id)?.position ?? 0) < row)))
        .filter((entry) => entry.date >= addDays(input.date, -BATCH_DAYS))
        .sort((a, b) => compareMeals(plan, b, a));
      const today = todayOf(context);
      const dishes = sources.flatMap((entry) => dishesOf(plan, entry.id).map((dish) => ({ entry, dish })));
      const { byRecipe } = await labelsOf(context, dishes.map(({ dish }) => dish.recipe_id), []);
      // F5: once cooked, what is free is what was made, less what was eaten then and what other meals take.
      const made = new Map<PlanDishId, number>();
      for (const { dish } of dishes) {
        if (dish.cook_id !== null && recipes !== undefined) {
          made.set(dish.id, (await recipes.getCook(context, { cook_id: dish.cook_id })).batch_g);
        }
      }
      return dishes.flatMap(({ entry, dish }): BatchOption[] => {
        const label = byRecipe.get(dish.recipe_id);
        if (label === undefined || label.deleted) {
          return [];
        }
        const { own, later } = eatenOf(plan, dish, today, removed);
        const batch = made.get(dish.id);
        const left_g = Grams.parse(Math.max(0, batch === undefined ? dish.extra_g - later : batch - own - later));
        return [{ dish_id: dish.id, date: entry.date, slot_id: entry.slot_id, recipe_id: dish.recipe_id, label, left_g }];
      });
    },

    async suggestBowl(context, raw) {
      requirePermission(context, "planner:read");
      const input = parseInput(SuggestBowlInput, raw);
      const { slot, removed } = await placeOf(context, input);
      if (recipes === undefined) {
        return fail({ code: "recipes_refused", refusal: { code: "template_not_found", template_id: input.template_id } });
      }
      const today = todayOf(context);
      const plan = await sized(context, await storage.transaction((tx) => readPlan(tx, today, input.date)), today, input.date, removed);
      // A new meal goes last in its slot, so those already there are before it.
      const before = [...plan.entries.values()].filter((entry) => entry.date < input.date || (entry.date === input.date && (plan.slots.get(entry.slot_id)?.position ?? 0) <= slot.position));
      try {
        return await recipes.fillTemplate(context, { template_id: input.template_id, on: input.date, people: input.people.length, before: toTake(plan, before, today, removed).slice(0, MOST_CHECKED) });
      } catch (error) {
        if (error instanceof RecipesFailure) {
          return fail({ code: "recipes_refused", refusal: error.error });
        }
        throw error;
      }
    },

    async previewPortions(context, raw) {
      requirePermission(context, "planner:read");
      const input = parseInput(PreviewPortionsInput, raw);
      const today = todayOf(context);
      const stored = await storage.transaction((tx) => readPlan(tx, input.date, input.date));
      const { removed } = await peopleOf(context);
      const tracking = nutrition === undefined ? [] : (await nutrition.listTracking(context)).person_ids;
      const none: PortionPreview = { people: input.portions.map((row) => ({ person_id: row.person_id, capable: false, grams: null, unbalanced: null })) };
      if (nutrition === undefined || tracking.length === 0) {
        return none;
      }
      // The other meals of the day count as they come to now.
      const plan = await sized(context, stored, input.date, input.date, removed);
      const previewed: Previewed = { plan, input, ...(await previewOf(context, input, plan)), today, removed };
      if (!previewed.sizable) {
        return none;
      }
      const { days } = await nutrition.autoPortions(context, { days: previewDays(previewed) });
      // A4: why a day can't be balanced is only for someone with nutrition on.
      const lacking = tracking.includes(personOf(context))
        ? new Map(days.flatMap((day) => {
            const first = day.status === "unknown_value" ? firstLacking(previewed, day) : null;
            return first === null ? [] : [[day.person_id, first] as const];
          }))
        : new Map<PersonId, NonNullable<ReturnType<typeof firstLacking>>>();
      const { byFood } = await labelsOf(context, [], [...lacking.values()].map((each) => each.food_id));
      return {
        people: input.portions.map((row) => {
          const day = days.find((each) => each.person_id === row.person_id);
          // F3a: a meal in a slot given no share isn't sized.
          const shares = sharesOf(plan, row.person_id);
          const given = shares === null || (shares.get(input.slot_id) ?? 0) > 0;
          const capable = given && tracking.includes(row.person_id) && day !== undefined && day.status !== "no_energy_target";
          const automatic = capable && row.origin === "auto";
          const grams = automatic && day.status === "balanced" ? (day.portions.find((each) => each.entry_id === input.entry_id)?.grams ?? null) : null;
          const why = automatic ? lacking.get(row.person_id) : undefined;
          const label = why === undefined ? undefined : byFood.get(why.food_id);
          return { person_id: row.person_id, capable, grams, unbalanced: why === undefined || label === undefined ? null : { date: input.date, slot_id: why.slot_id, food_id: why.food_id, label, codes: [...why.codes] } };
        }),
      };
    },

    async checkPlace(context, raw) {
      requirePermission(context, "planner:write");
      await placeOf(context, parseInput(MealPlace, raw));
    },

    async checkPastPlace(context, raw) {
      requirePermission(context, "planner:write");
      await placeOf(context, parseInput(MealPlace, raw), "gone_by");
    },

    async recipeToCook(context, raw) {
      requirePermission(context, "planner:read");
      const input = parseInput(EntryIdInput, raw);
      const [dish] = await storage.transaction((tx) => tx.listDishes([input.id]));
      return dish?.recipe_id ?? null;
    },

    addEntry: (context, raw) => add(context, raw, "to_come"),
    addPastEntry: (context, raw) => add(context, raw, "gone_by"),

    async correctEntry(context, raw) {
      requirePermission(context, "planner:write");
      const input = parseInput(CorrectEntryInput, raw);
      const today = todayOf(context);
      const { current } = await peopleOf(context);
      const asked = input.portions.map((row, index) => ({ person_id: row.person_id, grams: amountOf(row.grams, `portions.${String(index)}.grams`) }));
      await storage.transaction(async (tx) => {
        const entry = (await tx.getEntry(input.id)) ?? fail({ code: "entry_not_found", entry_id: input.id });
        if (entry.date >= today) {
          fail({ code: "day_not_past" });
        }
        const [dish] = await tx.listDishes([entry.id]);
        const before = await tx.listPortions([entry.id]);
        const unknown = asked.find((row) => !current.includes(row.person_id) && !before.some((old) => old.person_id === row.person_id));
        if (unknown !== undefined) {
          fail({ code: "person_not_found", person_id: unknown.person_id });
        }
        const unchanged = (row: (typeof asked)[number]) => before.find((old) => old.person_id === row.person_id && old.grams === row.grams);
        if (asked.length === before.length && asked.every((row) => unchanged(row) !== undefined)) {
          return;
        }
        if (asked.length === 0 && entry.done_at === null && (dish === undefined || dish.cook_id === null)) {
          fail({ code: "invalid_input", field: "portions", reason: "too_small" });
        }
        if (entry.updated_at !== input.expected_updated_at) {
          fail({ code: "changed_since_read", current_updated_at: entry.updated_at });
        }
        const stamp = now();
        const updated_at = nextVersion(stamp, entry.updated_at);
        await tx.updateEntry({ ...entry, updated_at });
        await tx.setPortions(
          entry.id,
          // A portion left as it was stays what it was; a changed one is typed, and no longer as weighed.
          asked.map((row) => unchanged(row) ?? { ...row, origin: "manual" as const, plate_weighed: false, entry_id: entry.id, dish_id: dish?.id ?? null, created_at: before.find((old) => old.person_id === row.person_id)?.created_at ?? stamp, updated_at }),
        );
        await endSkips(tx, entry.date, entry.slot_id, asked.map((row) => row.person_id));
        await publish(tx, stamp, { type: "planner.day.changed", subject: entry.date, data: {} });
      });
    },

    async removePastEntry(context, raw) {
      requirePermission(context, "planner:write");
      const input = parseInput(EntryIdInput, raw);
      await remove(input.id, "gone_by", todayOf(context));
    },

    async updateEntry(context, raw) {
      requirePermission(context, "planner:write");
      const input = parseInput(UpdateEntryInput, raw);
      const extra = amountOf(input.extra_g, "extra_g", true);
      const today = todayOf(context);
      const portions = portionsFrom(input.portions, (await peopleOf(context)).current);
      await storage.transaction(async (tx) => {
        const entry = (await tx.getEntry(input.id)) ?? fail({ code: "entry_not_found", entry_id: input.id });
        const [dish] = await tx.listDishes([entry.id]);
        const before = await tx.listPortions([entry.id]);
        if (entry.date < today) {
          fail({ code: "day_past" });
        }
        if (entry.done_at !== null || (dish !== undefined && dish.cook_id !== null)) {
          fail({ code: "entry_done", entry_id: entry.id });
        }
        if (fingerprint(before) === fingerprint(portions) && (dish === undefined || dish.extra_g === extra)) {
          return;
        }
        if (entry.updated_at !== input.expected_updated_at) {
          fail({ code: "changed_since_read", current_updated_at: entry.updated_at });
        }
        const stamp = now();
        const updated_at = nextVersion(stamp, entry.updated_at);
        await tx.updateEntry({ ...entry, updated_at });
        if (dish !== undefined && dish.extra_g !== extra) {
          await tx.updateDish({ ...dish, extra_g: extra, updated_at });
        }
        await tx.setPortions(
          entry.id,
          portions.map((row) => ({ ...row, plate_weighed: false, entry_id: entry.id, dish_id: dish?.id ?? null, created_at: before.find((old) => old.person_id === row.person_id)?.created_at ?? stamp, updated_at })),
        );
        await endSkips(tx, entry.date, entry.slot_id, portions.map((row) => row.person_id));
        await publish(tx, stamp, { type: "planner.day.changed", subject: entry.date, data: {} });
      });
    },

    async removeEntry(context, raw) {
      requirePermission(context, "planner:write");
      const input = parseInput(EntryIdInput, raw);
      await remove(input.id, "to_come", todayOf(context));
    },

    async checkCooked(context, raw) {
      requirePermission(context, "planner:write");
      const input = parseInput(CookedMealInput, raw);
      const { entry, dish, before, stored } = await storage.transaction(async (tx) => {
        const found = await dishToCook(tx, input);
        return { ...found, before: await tx.listPortions([found.entry.id]), stored: await readPlan(tx, found.entry.date, found.entry.date) };
      });
      await eatenFrom(context, input.eaten, before);
      // F3: what the automatic portions of this meal and of those eaten from it come to before stock changes.
      const { removed } = await peopleOf(context);
      const plan = await sized(context, stored, entry.date, entry.date, removed);
      return plan.portions
        .filter((portion) => portion.origin === "auto" && (portion.entry_id === entry.id || plan.entries.get(portion.entry_id)?.batch_dish_id === dish.id))
        .map((portion): SettledPortion => ({ entry_id: portion.entry_id, person_id: portion.person_id, grams: toNumber(Grams.parse(portion.grams)) }));
    },

    async markCooked(context, raw) {
      requirePermission(context, "planner:write");
      const input = parseInput(CookedMealInput, raw);
      // Who ate was checked before stock changed (`checkCooked`), and can't stop the cook now.
      const eaten = input.eaten.map((row, index) => ({ person_id: row.person_id, grams: amountOf(row.grams, `eaten.${String(index)}.grams`) }));
      const settled = new Map(input.settled.map((row, index) => [`${row.entry_id} ${row.person_id}`, amountOf(row.grams, `settled.${String(index)}.grams`)]));
      await storage.transaction(async (tx) => {
        // Stock has changed by now: a meal removed meanwhile can't stop the cook.
        if ((await tx.getEntry(input.entry_id)) === null) {
          return;
        }
        const { entry, dish } = await dishToCook(tx, input);
        if (dish.cook_id === input.cook_id) {
          return;
        }
        const stamp = now();
        const updated_at = nextVersion(stamp, entry.updated_at);
        const before = await tx.listPortions([entry.id]);
        await tx.updateEntry({ ...entry, updated_at });
        await tx.updateDish({ ...dish, cook_id: input.cook_id, updated_at });
        await tx.setPortions(
          entry.id,
          eaten.map((row) => {
            const old = before.find((portion) => portion.person_id === row.person_id);
            // Unchanged from what the plan said, stored or worked out: it stays what it was, and is freed by an undo.
            const kept = old !== undefined && (old.grams === row.grams || settled.get(`${entry.id} ${row.person_id}`) === row.grams);
            const origin = kept ? old.origin : "manual";
            return { ...row, origin, plate_weighed: input.plates_weighed, entry_id: entry.id, dish_id: dish.id, created_at: old?.created_at ?? stamp, updated_at };
          }),
        );
        await endSkips(tx, entry.date, entry.slot_id, eaten.map((row) => row.person_id));
        await publish(tx, stamp, { type: "planner.day.changed", subject: entry.date, data: {} });
        // F3: the meals eaten from this batch are fixed from now on, at what they came to.
        for (const eater of await tx.listEntriesEating([dish.id])) {
          const rows = await tx.listPortions([eater.id]);
          const next = rows.map((portion) => {
            const grams = portion.origin === "auto" ? settled.get(`${eater.id} ${portion.person_id}`) : undefined;
            return grams === undefined || grams === portion.grams ? portion : { ...portion, grams, updated_at: nextVersion(stamp, portion.updated_at) };
          });
          if (next.some((portion, at) => portion !== rows[at])) {
            await tx.updateEntry({ ...eater, updated_at: nextVersion(stamp, eater.updated_at) });
            await tx.setPortions(eater.id, next);
            await publish(tx, stamp, { type: "planner.day.changed", subject: eater.date, data: {} });
          }
        }
      });
    },

    async unmarkCooked(context, raw) {
      requirePermission(context, "planner:write");
      const input = parseInput(CookedAsInput, raw);
      await storage.transaction(async (tx) => {
        const dish = await tx.getDishByCook(input.cook_id);
        const entry = dish === null ? null : await tx.getEntry(dish.entry_id);
        if (dish === null || entry === null) {
          return;
        }
        const stamp = now();
        const updated_at = nextVersion(stamp, entry.updated_at);
        await tx.updateEntry({ ...entry, updated_at });
        await tx.updateDish({ ...dish, cook_id: null, updated_at });
        await publish(tx, stamp, { type: "planner.day.changed", subject: entry.date, data: {} });
      });
    },

    async planEaten(context, raw) {
      requirePermission(context, "planner:write");
      const input = parseInput(EatenMealInput, raw);
      const { removed } = await peopleOf(context);
      const found = await storage.transaction(async (tx) => {
        const entry = (await tx.getEntry(input.entry_id)) ?? fail({ code: "entry_not_found", entry_id: input.entry_id });
        if (entry.kind === "cook") {
          fail({ code: "wrong_meal", entry_id: entry.id });
        }
        if (entry.done_at !== null) {
          return entry.eaten_id === input.eaten_id ? null : fail({ code: "entry_done", entry_id: entry.id });
        }
        const batch = entry.batch_dish_id === null ? null : await tx.getDish(entry.batch_dish_id);
        if (entry.kind === "from_batch" && (batch === null || batch.cook_id === null)) {
          fail({ code: "batch_not_cooked", entry_id: entry.id });
        }
        return { entry, batch, portions: await effectivePortions(tx, context, entry, removed) };
      });
      if (found === null) {
        return null;
      }
      const amount = toNumber(Grams.parse(found.portions.reduce((sum, portion) => sum + portion.grams, 0)));
      if (found.entry.food_id !== null) {
        return { food_id: found.entry.food_id, amount };
      }
      // Leftovers are eaten out of the dish's packages.
      const recipe_id = found.batch?.recipe_id ?? fail({ code: "wrong_meal", entry_id: found.entry.id });
      if (recipes === undefined) {
        return fail({ code: "recipe_not_found", recipe_id });
      }
      const { recipe } = await recipes.getRecipe(context, { id: recipe_id });
      return { food_id: recipe.output_food_id, amount };
    },

    async markEaten(context, raw) {
      requirePermission(context, "planner:write");
      const input = parseInput(EatenMealInput, raw);
      const { removed } = await peopleOf(context);
      await storage.transaction(async (tx) => {
        const entry = await tx.getEntry(input.entry_id);
        if (entry === null || entry.done_at !== null) {
          return;
        }
        const portions = await effectivePortions(tx, context, entry, removed);
        const stamp = now();
        const updated_at = nextVersion(stamp, entry.updated_at);
        await tx.updateEntry({ ...entry, done_at: stamp, eaten_id: input.eaten_id, updated_at });
        await tx.setPortions(entry.id, portions);
        await publish(tx, stamp, { type: "planner.day.changed", subject: entry.date, data: {} });
      });
    },

    async eatenAs(context, raw) {
      requirePermission(context, "planner:read");
      const input = parseInput(EntryIdInput, raw);
      const entry = await storage.transaction((tx) => tx.getEntry(input.id));
      return entry?.eaten_id ?? null;
    },

    async unmarkEaten(context, raw) {
      requirePermission(context, "planner:write");
      const input = parseInput(EatenMealInput, raw);
      await storage.transaction(async (tx) => {
        const entry = await tx.getEntry(input.entry_id);
        if (entry === null || entry.eaten_id !== input.eaten_id) {
          return;
        }
        const stamp = now();
        await tx.updateEntry({ ...entry, done_at: null, eaten_id: null, updated_at: nextVersion(stamp, entry.updated_at) });
        await publish(tx, stamp, { type: "planner.day.changed", subject: entry.date, data: {} });
      });
    },

    async listEvents(context, raw) {
      requirePermission(context, "planner:read");
      const input = parseInput(ListEventsInput, raw);
      const rows = await storage.transaction((tx) => tx.listEvents(input.after, input.limit));
      return rows.map(eventOf);
    },

    pruneEvents() {
      const cutoff = timestampFromMillis(timestampToMillis(now()) - EVENT_RETENTION_DAYS * 86_400_000);
      return storage.transaction((tx) => tx.deleteEventsBefore(cutoff));
    },
  };
}
