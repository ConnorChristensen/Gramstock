// Reading the days that were saved, as `totals` adds them up (F10): from nutrition's own rows only, so that nothing
// changed since can change them.
import { mostPer100g } from "@gramstock/nutrition-contract/nutrients";
import type { NutritionStorage } from "@gramstock/nutrition-contract/storage";
import type { LocalDate } from "@gramstock/shared/dates";
import { toNumber } from "@gramstock/shared/amounts/shared";
import type { FoodId, PersonId, PlanEntryId } from "@gramstock/shared/ids";
import { noValue } from "./calc/recipe.ts";
import { figuresOfKept } from "./kept.ts";
import type { Valued } from "./value-meals.ts";

/** A person's day with the figures of its meals, per 100. */
export interface ValuedDay {
  readonly person_id: PersonId;
  readonly date: LocalDate;
  readonly meals: readonly (Valued & { readonly entry_id: PlanEntryId; readonly grams: number; readonly plate_weighed: boolean })[];
  readonly skipped_share: number;
  readonly skipped_meals: number;
}

export interface SavedDays {
  /** Those with a meal or a skip. */
  readonly days: ValuedDay[];
  readonly notSaved: { person_id: PersonId; date: LocalDate }[];
  readonly names: { food_id: FoodId; name: string }[];
}

export async function savedDays(storage: NutritionStorage, dates: readonly LocalDate[], people: readonly PersonId[]): Promise<SavedDays> {
  return storage.transaction(async (tx) => {
    const days: ValuedDay[] = [];
    const notSaved: SavedDays["notSaved"] = [];
    const names = new Map<FoodId, string>();
    for (const date of dates) {
      const saved = new Map((await tx.listSnapshotPeople(date)).map((row) => [row.person_id, row]));
      const dishes = [];
      for (const dish of await tx.listSnapshotDishes(date)) {
        const kept = figuresOfKept(dish, await tx.listSnapshotValues(dish.id), await tx.listSnapshotGroups(dish.id));
        const figures = { ...kept, group: kept.group ?? noValue(dish.food_id, mostPer100g("fibre")) };
        for (const { food_id, name } of dish.names) {
          names.set(food_id, name);
        }
        dishes.push({ dish, figures, eaten: await tx.listSnapshotEaten(dish.id) });
      }
      for (const person_id of people) {
        const row = saved.get(person_id);
        if (row === undefined) {
          notSaved.push({ person_id, date });
          continue;
        }
        const meals = dishes.flatMap(({ dish, figures, eaten }) => {
          const portion = eaten.find((each) => each.person_id === person_id);
          const estimated = dish.weight_estimated ? dish.food_id : null;
          return portion === undefined ? [] : [{ entry_id: dish.plan_entry_id, grams: toNumber(portion.grams), plate_weighed: portion.plate_weighed, figures, estimated }];
        });
        if (meals.length > 0 || row.skipped_meals > 0) {
          days.push({ person_id, date, meals, skipped_share: row.skipped_share, skipped_meals: row.skipped_meals });
        }
      }
    }
    return { days, notSaved, names: [...names].map(([food_id, name]) => ({ food_id, name })) };
  });
}
