// Saving days that have ended (F10): which are due, a day's meals with their values as they are then, and who ate a
// meal of a saved day when that changes. A saved dish's values are never worked out again.
import type { Nutrition } from "@gramstock/nutrition-contract/api";
import { CorrectSnapshotInput, DaysToSaveInput, SnapshotInput, StartSavingInput } from "@gramstock/nutrition-contract/inputs";
import type { CookNutrition } from "@gramstock/nutrition-contract/inputs";
import type { IdentityForNutrition } from "@gramstock/nutrition-contract/ports";
import type { PersonSettingsRecord, SnapshotEatenRecord } from "@gramstock/nutrition-contract/records";
import type { NutritionTransaction } from "@gramstock/nutrition-contract/storage";
import { Grams, gram } from "@gramstock/shared/amounts/gram";
import { addDays } from "@gramstock/shared/dates";
import type { LocalDate, Timestamp } from "@gramstock/shared/dates";
import { newId, SnapshotDishId } from "@gramstock/shared/ids";
import type { FoodId, PersonId, RecipeId } from "@gramstock/shared/ids";
import type { RequestContext } from "@gramstock/shared/request-context";
import { GUIDELINE } from "./data/guideline.ts";
import { publish } from "./events.ts";
import { keptOf, rowsOf } from "./kept.ts";
import { viaRecipes } from "./recipes-access.ts";
import { fail, parseInput, requirePermission } from "./support.ts";
import type { TreeDependencies } from "./tree.ts";
import { valueMeals } from "./value-meals.ts";

export interface DayDependencies extends TreeDependencies {
  readonly identity: IdentityForNutrition;
  readonly now: () => Timestamp;
}

/** Every food a kept figure names, so that its name can be kept with it. */
function namedIn(nutrition: CookNutrition): FoodId[] {
  const lacking = [...Object.values(nutrition.values), ...(nutrition.fruit_veg === undefined ? [] : [nutrition.fruit_veg])].flatMap((value) => (value.status === "known" ? [] : value.missing));
  return [...new Set([...lacking, ...nutrition.generic, ...nutrition.spreads.map((spread) => spread.food_id), ...nutrition.assumed_density, ...nutrition.to_taste, ...nutrition.guessed])];
}

type Meals = ReturnType<typeof SnapshotInput.parse>["entries"];

export function dayOperations(deps: DayDependencies): Pick<Nutrition, "startSaving" | "daysToSave" | "snapshot" | "correctSnapshot"> {
  const { storage, catalog, identity, recipes, now } = deps;

  /** A4: the people of the household who have nutrition on. */
  async function trackedIn(tx: NutritionTransaction, current: ReadonlySet<PersonId>): Promise<PersonSettingsRecord[]> {
    return (await tx.listPersonSettings()).filter((row) => row.tracking && current.has(row.person_id));
  }

  const peopleOf = async (context: RequestContext) => new Set((await identity.listPeople(context, {})).map((person) => person.id));

  /** What each meal serves was called, and the food it is: a recipe's dish, or the food eaten. */
  async function servedAs(context: RequestContext, entries: Meals) {
    const views = new Map<RecipeId, { label: string; food_id: FoodId }>();
    for (const { served } of entries) {
      if ((served.kind === "recipe" || served.kind === "cook") && !views.has(served.recipe_id)) {
        if (recipes === null) {
          return fail({ code: "recipe_not_found", recipe_id: served.recipe_id });
        }
        const { recipe } = await viaRecipes(() => recipes.getRecipe(context, { id: served.recipe_id }));
        views.set(served.recipe_id, { label: recipe.name, food_id: recipe.output_food_id });
      }
    }
    return views;
  }

  /**
   * Meals as they are saved, valued as their foods and recipes are now (F10, F10a). The reading is done here; each
   * meal's rows are then written by `writeDish`, in the caller's transaction.
   */
  async function valued(context: RequestContext, entries: Meals) {
    const valueOf = await valueMeals(deps, context, entries.map((entry) => entry.served));
    const recipesServed = await servedAs(context, entries);
    const meals = entries.map((entry) => ({ entry, nutrition: keptOf(valueOf(entry.served).figures) }));
    const foods = entries.flatMap(({ served }) => (served.kind === "food" ? [served.food_id] : []));
    const ids = [...new Set([...foods, ...meals.flatMap((meal) => namedIn(meal.nutrition))])];
    const names = new Map((ids.length === 0 ? [] : await catalog.getFoods(context, { ids })).map((view) => [view.food.id, view.food.name]));
    return meals.flatMap(({ entry, nutrition }) => {
      const { served } = entry;
      if (served.kind === "lines") {
        // A bowl not yet saved is never a meal of the plan.
        return [];
      }
      const dish =
        served.kind === "food"
          ? { label: names.get(served.food_id) ?? "", food_id: served.food_id }
          : (recipesServed.get(served.recipe_id) ?? fail({ code: "recipe_not_found", recipe_id: served.recipe_id }));
      const named = [...new Set([dish.food_id, ...namedIn(nutrition)])].flatMap((food_id) => {
        const name = names.get(food_id);
        return name === undefined ? [] : [{ food_id, name }];
      });
      return [{ entry, dish: { ...dish, names: named }, nutrition }];
    });
  }

  async function writeDish(tx: NutritionTransaction, meal: Awaited<ReturnType<typeof valued>>[number], date: LocalDate, added_later: boolean, tracked: ReadonlySet<PersonId>, stamp: Timestamp): Promise<void> {
    const id = newId(SnapshotDishId);
    const stamps = { created_at: stamp, updated_at: stamp };
    const { basis, values, groups } = rowsOf(meal.nutrition);
    await tx.insertSnapshotDish({ id, date, plan_entry_id: meal.entry.entry_id, ...meal.dish, ...basis, added_later, ...stamps });
    await tx.insertSnapshotValues(values.map((row) => ({ dish_id: id, ...row, ...stamps })));
    await tx.insertSnapshotGroups(groups.map((row) => ({ dish_id: id, ...row, ...stamps })));
    await tx.setSnapshotEaten(
      id,
      // A4: only those who had nutrition on that day have their grams kept.
      meal.entry.portions
        .filter((portion) => tracked.has(portion.person_id))
        .map((portion) => ({ dish_id: id, person_id: portion.person_id, grams: gram.of(portion.grams), plate_weighed: portion.plate_weighed, ...stamps })),
    );
  }

  return {
    async startSaving(context, raw) {
      requirePermission(context, "nutrition:write");
      const { today } = parseInput(StartSavingInput, raw);
      await storage.transaction(async (tx) => {
        if ((await tx.getHouseholdSettings()) === null) {
          const stamp = now();
          await tx.insertHouseholdSettings({ saving_since: today, created_at: stamp, updated_at: stamp });
        }
      });
    },

    async daysToSave(context, raw) {
      requirePermission(context, "nutrition:read");
      const { until } = parseInput(DaysToSaveInput, raw);
      const current = await peopleOf(context);
      const from = await storage.transaction(async (tx): Promise<LocalDate | null> => {
        const settings = await tx.getHouseholdSettings();
        const [first] = (await trackedIn(tx, current)).flatMap((row) => row.tracking_since ?? []).sort();
        if (settings === null || first === undefined) {
          return null;
        }
        const last = await tx.lastSnapshotDay();
        const starts = [settings.saving_since, first, ...(last === null ? [] : [addDays(last.date, 1)])].sort();
        return starts.at(-1) ?? null;
      });
      const dates: LocalDate[] = [];
      for (let date = from; date !== null && date <= until; date = addDays(date, 1)) {
        dates.push(date);
      }
      return { dates };
    },

    async snapshot(context, raw) {
      requirePermission(context, "nutrition:write");
      const input = parseInput(SnapshotInput, raw);
      const current = await peopleOf(context);
      const wanted = await storage.transaction(async (tx) => (await tx.getSnapshotDay(input.date)) === null && (await trackedIn(tx, current)).length > 0);
      if (!wanted) {
        return;
      }
      const meals = await valued(context, input.entries);

      await storage.transaction(async (tx) => {
        const tracked = await trackedIn(tx, current);
        if ((await tx.getSnapshotDay(input.date)) !== null || tracked.length === 0) {
          return;
        }
        const stamp = now();
        const stamps = { created_at: stamp, updated_at: stamp };
        await tx.insertSnapshotDay({ date: input.date, guideline_version: GUIDELINE.version, ...stamps });
        for (const { person_id } of tracked) {
          const skip = input.skipped.find((row) => row.person_id === person_id);
          await tx.putSnapshotPerson({ date: input.date, person_id, skipped_share: skip?.skipped_share ?? 0, skipped_meals: skip?.skipped_meals ?? 0, ...stamps });
        }
        const people = new Set(tracked.map((row) => row.person_id));
        for (const meal of meals) {
          await writeDish(tx, meal, input.date, false, people, stamp);
        }
        await publish(tx, stamp, { type: "nutrition.day.changed", subject: input.date, data: {} });
      });
    },

    async correctSnapshot(context, raw) {
      requirePermission(context, "nutrition:write");
      const input = parseInput(CorrectSnapshotInput, raw);
      // The meals new to the day, which are valued as they are now (F10a). The others keep their values.
      const unsaved = await storage.transaction(async (tx) => {
        if ((await tx.getSnapshotDay(input.date)) === null) {
          return null;
        }
        const saved = new Set((await tx.listSnapshotDishes(input.date)).map((row) => row.plan_entry_id));
        return input.entries.filter((entry) => !saved.has(entry.entry_id));
      });
      if (unsaved === null) {
        return;
      }
      const added = unsaved.length === 0 ? [] : await valued(context, unsaved);

      await storage.transaction(async (tx) => {
        const people = new Map((await tx.listSnapshotPeople(input.date)).map((row) => [row.person_id, row]));
        const dishes = new Map((await tx.listSnapshotDishes(input.date)).map((row) => [row.plan_entry_id, row]));
        const stamp = now();
        let changed = false;
        // Who ate a meal and didn't before.
        const eating = new Set<PersonId>();
        for (const entry_id of input.removed) {
          const dish = dishes.get(entry_id);
          if (dish !== undefined) {
            await tx.deleteSnapshotDish(dish.id);
            changed = true;
          }
        }
        for (const meal of added) {
          if (!dishes.has(meal.entry.entry_id)) {
            await writeDish(tx, meal, input.date, true, new Set(people.keys()), stamp);
            for (const portion of meal.entry.portions) {
              eating.add(portion.person_id);
            }
            changed = true;
          }
        }
        for (const entry of input.entries) {
          const dish = dishes.get(entry.entry_id);
          if (dish === undefined) {
            continue;
          }
          const before = await tx.listSnapshotEaten(dish.id);
          const rows = entry.portions
            .filter((portion) => people.has(portion.person_id))
            .map((portion): SnapshotEatenRecord => {
              const old = before.find((row) => row.person_id === portion.person_id);
              const grams: Grams = gram.of(portion.grams);
              const { plate_weighed } = portion;
              return old?.grams === grams && old.plate_weighed === plate_weighed ? old : { dish_id: dish.id, person_id: portion.person_id, grams, plate_weighed, created_at: old?.created_at ?? stamp, updated_at: stamp };
            });
          if (rows.length === before.length && rows.every((row) => before.includes(row))) {
            continue;
          }
          await tx.setSnapshotEaten(dish.id, rows);
          for (const row of rows.filter((each) => !before.some((old) => old.person_id === each.person_id))) {
            eating.add(row.person_id);
          }
          changed = true;
        }
        // F2a: a skip added or ended is as the plan has it now; eating a meal ends the skip of it, so the day's targets
        // aren't lowered for it any more. Other skips stay as they were saved.
        for (const saved of people.values()) {
          const skip = input.skipped.find((row) => row.person_id === saved.person_id);
          if (skip === undefined) {
            continue;
          }
          const redone = input.reskipped.includes(saved.person_id) || (eating.has(saved.person_id) && skip.skipped_meals < saved.skipped_meals);
          if (redone && (skip.skipped_meals !== saved.skipped_meals || skip.skipped_share !== saved.skipped_share)) {
            await tx.putSnapshotPerson({ ...saved, skipped_share: skip.skipped_share, skipped_meals: skip.skipped_meals, updated_at: stamp });
            changed = true;
          }
        }
        if (changed) {
          await publish(tx, stamp, { type: "nutrition.day.changed", subject: input.date, data: {} });
        }
      });
    },
  };
}
