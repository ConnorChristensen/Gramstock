// The storage test suite every nutrition adapter must pass (ERD section 2). It is a list of named tests that need no
// test framework, so any runner can register them:
//   for (const t of storageTests(() => makeAdapter())) test(t.name, t.run);
// `create` must return an empty storage each time it is called. Failures throw `SuiteFailure`.
import { LocalDate, Timestamp } from "@gramstock/shared/dates";
import type { EventRecord } from "@gramstock/shared/events";
import { Grams } from "@gramstock/shared/amounts/gram";
import { CookId, EventId, FoodId, newId, PersonId, PlanEntryId, SnapshotDishId, TargetId } from "@gramstock/shared/ids";
import { Per100, PerDay } from "./nutrients.ts";
import type { CookGroupRecord, CookRecord, CookValueRecord, FoodRecord, FoodValueRecord, GroupTagRecord, PersonSettingsRecord, SnapshotDayRecord, SnapshotDishRecord, SnapshotEatenRecord, SnapshotPersonRecord, SnapshotValueRecord, TargetRecord } from "./records.ts";
import { StorageConflict, StorageNotFound } from "./storage.ts";
import type { NutritionStorage } from "./storage.ts";

export class SuiteFailure extends Error {
  constructor(what: string) {
    super(what);
    this.name = "SuiteFailure";
  }
}

export interface StorageTest {
  readonly name: string;
  readonly run: () => Promise<void>;
}

function check(condition: boolean, what: string): void {
  if (!condition) {
    throw new SuiteFailure(what);
  }
}

/** Plain data (rows, arrays of rows) compared by content, whatever the order of a row's fields. */
function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, inner: unknown) =>
    typeof inner === "object" && inner !== null && !Array.isArray(inner) ? Object.fromEntries(Object.entries(inner).sort(([a], [b]) => (a < b ? -1 : 1))) : inner,
  );
}

function expectData(actual: unknown, expected: unknown, what: string): void {
  check(canonical(actual) === canonical(expected), `${what}: expected ${canonical(expected)}, got ${canonical(actual)}`);
}

async function expectThrows(work: () => Promise<unknown>, kind: abstract new (...args: never[]) => Error, what: string): Promise<void> {
  try {
    await work();
  } catch (error) {
    check(error instanceof kind, `${what}: threw ${String(error)} instead of ${kind.name}`);
    return;
  }
  throw new SuiteFailure(`${what}: did not throw`);
}

const T1 = Timestamp.parse("2026-01-01T10:00:00.000Z");
const T2 = Timestamp.parse("2026-01-01T11:00:00.000Z");
const stamps = { created_at: T1, updated_at: T1 };

function food(): FoodRecord {
  return { food_id: newId(FoodId), ...stamps };
}

function value(of: FoodRecord, nutrient_code: FoodValueRecord["nutrient_code"], per_100: number): FoodValueRecord {
  return { food_id: of.food_id, nutrient_code, per_100: Per100.parse(per_100), per_measure: null, source: "label", is_estimate: false, ...stamps };
}

function person(): PersonSettingsRecord {
  return { person_id: newId(PersonId), tracking: true, tracking_since: LocalDate.parse("2026-01-01"), energy_unit: null, on_target_percent: 10, close_percent: 20, ...stamps };
}

function eventOf(at: Timestamp): EventRecord {
  return { id: newId(EventId), type: "nutrition.settings.changed", subject: newId(PersonId), data: {}, occurred_at: at };
}

/** The tests, in the order they should be reported. */
export function storageTests(create: () => NutritionStorage): StorageTest[] {
  const tests: StorageTest[] = [];
  const add = (name: string, run: (storage: NutritionStorage) => Promise<void>): void => {
    tests.push({ name, run: () => run(create()) });
  };

  add("a food's row is inserted once and updated only if there", async (storage) => {
    const row = food();
    await storage.transaction(async (tx) => {
      expectData(await tx.getFood(row.food_id), null, "none yet");
      await tx.insertFood(row);
    });
    await expectThrows(() => storage.transaction((tx) => tx.insertFood(row)), StorageConflict, "twice");
    await expectThrows(() => storage.transaction((tx) => tx.updateFood(food())), StorageNotFound, "a missing one");
    await storage.transaction((tx) => tx.updateFood({ ...row, updated_at: T2 }));
    await storage.transaction(async (tx) => {
      expectData(await tx.getFood(row.food_id), { ...row, updated_at: T2 }, "updated");
    });
  });

  add("a food's values are replaced as a whole, and listed by nutrient", async (storage) => {
    const [mine, other] = [food(), food()];
    await storage.transaction(async (tx) => {
      await tx.insertFood(mine);
      await tx.insertFood(other);
      await tx.setValues(mine.food_id, [value(mine, "protein", 5000), value(mine, "energy_kcal", 0)]);
      await tx.setValues(other.food_id, [value(other, "fat", 1)]);
    });
    await storage.transaction(async (tx) => {
      expectData(await tx.listValues(mine.food_id), [value(mine, "energy_kcal", 0), value(mine, "protein", 5000)], "both, 0 kept");
      await tx.setValues(mine.food_id, [{ ...value(mine, "salt", 250), per_measure: "g" }]);
      expectData(await tx.listValues(mine.food_id), [{ ...value(mine, "salt", 250), per_measure: "g" }], "replaced, with the unit it is per 100 of");
      await tx.setValues(mine.food_id, []);
      expectData(await tx.listValues(mine.food_id), [], "cleared");
      expectData(await tx.listValues(other.food_id), [value(other, "fat", 1)], "the other's stay");
    });
  });

  add("a cook is inserted once with its values, and deleted with them", async (storage) => {
    const [mine, other] = [newId(CookId), newId(CookId)];
    const flour = newId(FoodId);
    const cook = (cook_id: CookRecord["cook_id"]): CookRecord => ({
      cook_id,
      weight_estimated: true,
      generic: [flour],
      spreads: [{ food_id: flour, adds: { energy_kcal: 12.5, protein: 0, carbohydrate: 0, fat: 0, fibre: 0, sugars: 0, saturated_fat: 0, salt: 0 } }],
      assumed_density: [],
      excluded_to_taste: [],
      missing: { salt: [flour] },
      group_missing: [],
      guessed: [flour],
      ...stamps,
    });
    const cookValue = (cook_id: CookRecord["cook_id"], nutrient_code: CookValueRecord["nutrient_code"], partial: boolean): CookValueRecord => ({
      cook_id,
      nutrient_code,
      min: Per100.parse(0),
      avg: Per100.parse(500),
      max: Per100.parse(1000),
      partial,
      ...stamps,
    });
    const cookGroup = (cook_id: CookRecord["cook_id"]): CookGroupRecord => ({ cook_id, food_group_id: "fruit_veg", min: Per100.parse(0), avg: Per100.parse(120_000), max: Per100.parse(240_000), partial: true, ...stamps });
    await storage.transaction(async (tx) => {
      expectData(await tx.getCook(mine), null, "none yet");
      await tx.insertCook(cook(mine));
      await tx.insertCook(cook(other));
      await tx.insertCookValues([cookValue(mine, "protein", false), cookValue(mine, "energy_kcal", true)]);
      await tx.insertCookValues([cookValue(other, "fat", false)]);
      await tx.insertCookGroups([cookGroup(mine)]);
      await tx.insertCookGroups([cookGroup(other)]);
    });
    await expectThrows(() => storage.transaction((tx) => tx.insertCook(cook(mine))), StorageConflict, "twice");
    await storage.transaction(async (tx) => {
      expectData(await tx.getCook(mine), cook(mine), "as inserted");
      expectData(await tx.listCookValues(mine), [cookValue(mine, "energy_kcal", true), cookValue(mine, "protein", false)], "by nutrient");
      expectData(await tx.listCookGroups(mine), [cookGroup(mine)], "its groups");
      check(await tx.deleteCook(mine), "deleted");
      expectData(await tx.listCookGroups(mine), [], "no groups");
      expectData(await tx.listCookGroups(other), [cookGroup(other)], "the other's groups stay");
      check(!(await tx.deleteCook(mine)), "gone already");
      expectData(await tx.getCook(mine), null, "no row");
      expectData(await tx.listCookValues(mine), [], "no values");
      expectData(await tx.listCookValues(other), [cookValue(other, "fat", false)], "the other's stay");
    });
  });

  add("cooks are listed, and saving begins once", async (storage) => {
    const cook_id = newId(CookId);
    const household = { saving_since: LocalDate.parse("2026-01-01"), ...stamps };
    await storage.transaction(async (tx) => {
      expectData(await tx.listCooks(), [], "no cook");
      await tx.insertCook({ cook_id, weight_estimated: false, generic: [], spreads: [], assumed_density: [], excluded_to_taste: [], missing: {}, group_missing: [], guessed: [], ...stamps });
      expectData(await tx.listCooks(), [cook_id], "one");
      expectData(await tx.getHouseholdSettings(), null, "not begun");
      await tx.insertHouseholdSettings(household);
    });
    await expectThrows(() => storage.transaction((tx) => tx.insertHouseholdSettings(household)), StorageConflict, "twice");
    await storage.transaction(async (tx) => {
      expectData(await tx.getHouseholdSettings(), household, "as inserted");
    });
  });

  add("a saved day is inserted once, with its people, dishes, values and who ate", async (storage) => {
    const day = (date: string): SnapshotDayRecord => ({ date: LocalDate.parse(date), guideline_version: "test-1", ...stamps });
    const [monday, tuesday] = [day("2026-01-05"), day("2026-01-06")];
    const flour = newId(FoodId);
    const dish: SnapshotDishRecord = {
      id: newId(SnapshotDishId),
      date: monday.date,
      plan_entry_id: newId(PlanEntryId),
      label: "Test porridge",
      food_id: newId(FoodId),
      weight_estimated: true,
      generic: [flour],
      spreads: [{ food_id: flour, adds: { energy_kcal: 12.5, protein: 0, carbohydrate: 0, fat: 0, fibre: 0, sugars: 0, saturated_fat: 0, salt: 0 } }],
      assumed_density: [],
      excluded_to_taste: [],
      missing: { salt: [flour] },
      group_missing: [flour],
      guessed: [],
      names: [{ food_id: flour, name: "Test flour" }],
      added_later: false,
      ...stamps,
    };
    const skipped: SnapshotPersonRecord = { date: monday.date, person_id: newId(PersonId), skipped_share: 1 / 3, skipped_meals: 1, ...stamps };
    const value: SnapshotValueRecord = { dish_id: dish.id, nutrient_code: "protein", min: Per100.parse(0), avg: Per100.parse(500), max: Per100.parse(1000), partial: true, ...stamps };
    const group = { dish_id: dish.id, food_group_id: "fruit_veg" as const, min: Per100.parse(0), avg: Per100.parse(0), max: Per100.parse(0), partial: false, ...stamps };
    const eaten: SnapshotEatenRecord = { dish_id: dish.id, person_id: skipped.person_id, grams: Grams.parse(350_000), plate_weighed: true, ...stamps };
    await storage.transaction(async (tx) => {
      expectData(await tx.lastSnapshotDay(), null, "none saved");
      await tx.insertSnapshotDay(tuesday);
      await tx.insertSnapshotDay(monday);
      await tx.putSnapshotPerson({ ...skipped, skipped_meals: 2 });
      await tx.putSnapshotPerson(skipped);
      await tx.insertSnapshotDish(dish);
      await tx.insertSnapshotValues([value]);
      await tx.insertSnapshotGroups([group]);
      await tx.setSnapshotEaten(dish.id, [eaten]);
    });
    await expectThrows(() => storage.transaction((tx) => tx.insertSnapshotDay(monday)), StorageConflict, "a day twice");
    await expectThrows(() => storage.transaction((tx) => tx.insertSnapshotDish({ ...dish, id: newId(SnapshotDishId) })), StorageConflict, "a meal twice");
    await storage.transaction(async (tx) => {
      expectData(await tx.getSnapshotDay(monday.date), monday, "the day");
      expectData(await tx.lastSnapshotDay(), tuesday, "the latest");
      expectData(await tx.listSnapshotPeople(monday.date), [skipped], "replaced");
      expectData(await tx.listSnapshotDishes(monday.date), [dish], "the dish");
      expectData(await tx.listSnapshotDishes(tuesday.date), [], "none that day");
      expectData(await tx.listSnapshotValues(dish.id), [value], "values");
      expectData(await tx.listSnapshotGroups(dish.id), [group], "groups");
      expectData(await tx.listSnapshotEaten(dish.id), [eaten], "eaten");
      await tx.setSnapshotEaten(dish.id, [{ ...eaten, grams: Grams.parse(100_000), updated_at: T2 }]);
      expectData(await tx.listSnapshotEaten(dish.id), [{ ...eaten, grams: Grams.parse(100_000), updated_at: T2 }], "corrected");
      await tx.setSnapshotEaten(dish.id, []);
      expectData(await tx.listSnapshotEaten(dish.id), [], "nobody");
      await tx.setSnapshotEaten(dish.id, [eaten]);
    });
    await storage.transaction((tx) => tx.deleteSnapshotDish(dish.id));
    await storage.transaction(async (tx) => {
      await tx.deleteSnapshotDish(dish.id);
      expectData(await tx.listSnapshotDishes(monday.date), [], "removed");
      expectData(await tx.listSnapshotValues(dish.id), [], "its values");
      expectData(await tx.listSnapshotGroups(dish.id), [], "its groups");
      expectData(await tx.listSnapshotEaten(dish.id), [], "who ate it");
      // The meal can be saved again.
      await tx.insertSnapshotDish({ ...dish, id: newId(SnapshotDishId), added_later: true });
    });
  });

  add("a person's settings are put, then replaced", async (storage) => {
    const row = person();
    await storage.transaction(async (tx) => {
      expectData(await tx.getPersonSettings(row.person_id), null, "none yet");
      await tx.putPersonSettings(row);
    });
    const off: PersonSettingsRecord = { ...row, tracking: false, tracking_since: null, energy_unit: "kJ", on_target_percent: 5, close_percent: 30, updated_at: T2 };
    await storage.transaction((tx) => tx.putPersonSettings(off));
    await storage.transaction(async (tx) => {
      expectData(await tx.getPersonSettings(row.person_id), off, "replaced");
      expectData(await tx.listPersonSettings(), [off], "listed");
    });
  });

  add("a target is put by person, nutrient or food group, kind and first day, and listed in that order", async (storage) => {
    const mine = newId(PersonId);
    const target = (nutrient_code: TargetRecord["nutrient_code"], valid_from: string, amount: number | null, person_id = mine): TargetRecord => ({
      id: newId(TargetId),
      person_id,
      nutrient_code,
      food_group_code: null,
      kind: "target",
      amount: amount === null ? null : PerDay.parse(amount),
      unit: "absolute",
      origin: "manual",
      valid_from: LocalDate.parse(valid_from),
      ...stamps,
    });
    const group: TargetRecord = { ...target(null, "2026-01-01", 400_000), food_group_code: "fruit_veg", kind: "min", origin: "guideline" };
    const [later, first, protein] = [target("energy_kcal", "2026-03-01", null), target("energy_kcal", "2026-01-01", 2_000_000), target("protein", "2026-01-01", 100_000)];
    await storage.transaction(async (tx) => {
      await tx.putTarget(protein);
      await tx.putTarget({ ...group, amount: PerDay.parse(1) });
      await tx.putTarget(group);
      await tx.putTarget(later);
      await tx.putTarget(first);
      await tx.putTarget(target("fat", "2026-01-01", 1000, newId(PersonId)));
    });
    const replaced: TargetRecord = { ...first, amount: PerDay.parse(1_800_000), updated_at: T2 };
    await storage.transaction((tx) => tx.putTarget(replaced));
    await storage.transaction(async (tx) => {
      expectData(await tx.listTargets(mine), [replaced, later, group, protein], "one row per day, only mine");
    });
  });

  add("a food group answer is put, replaced and deleted", async (storage) => {
    const [mine, other] = [newId(FoodId), newId(FoodId)].toSorted();
    if (mine === undefined || other === undefined) {
      return;
    }
    const tag = (food_id: GroupTagRecord["food_id"], in_group: boolean): GroupTagRecord => ({ food_id, food_group_code: "fruit_veg", in_group, ...stamps });
    await storage.transaction(async (tx) => {
      expectData(await tx.getGroupTag(mine, "fruit_veg"), null, "none yet");
      await tx.putGroupTag(tag(other, true));
      await tx.putGroupTag(tag(mine, true));
      await tx.putGroupTag(tag(mine, false));
    });
    await storage.transaction(async (tx) => {
      expectData(await tx.getGroupTag(mine, "fruit_veg"), tag(mine, false), "replaced");
      expectData(await tx.listGroupTags(), [tag(mine, false), tag(other, true)], "by food");
      check(await tx.deleteGroupTag(mine, "fruit_veg"), "deleted");
      check(!(await tx.deleteGroupTag(mine, "fruit_veg")), "gone already");
      expectData(await tx.listGroupTags(), [tag(other, true)], "the other's stays");
    });
  });

  add("rows returned are copies", async (storage) => {
    const row = person();
    await storage.transaction((tx) => tx.putPersonSettings(row));
    await storage.transaction(async (tx) => {
      const read = await tx.getPersonSettings(row.person_id);
      if (read !== null) {
        read.tracking = false;
      }
      expectData(await tx.getPersonSettings(row.person_id), row, "unchanged");
    });
  });

  add("a failed transaction leaves nothing behind", async (storage) => {
    const row = food();
    await expectThrows(
      () =>
        storage.transaction(async (tx) => {
          await tx.insertFood(row);
          await tx.insertEvent(eventOf(T1));
          throw new StorageNotFound("on purpose");
        }),
      StorageNotFound,
      "the error is passed on",
    );
    await storage.transaction(async (tx) => {
      expectData(await tx.getFood(row.food_id), null, "no food");
      expectData(await tx.listEvents(null, 10), [], "no event");
    });
  });

  add("events are read after one, oldest first, and old ones deleted", async (storage) => {
    const [old, newer] = [eventOf(T1), eventOf(T2)];
    await storage.transaction(async (tx) => {
      await tx.insertEvent(old);
      await tx.insertEvent(newer);
    });
    await storage.transaction(async (tx) => {
      expectData(await tx.listEvents(null, 1), [old], "limit");
      expectData(await tx.listEvents(old.id, 10), [newer], "after");
      check((await tx.deleteEventsBefore(T2)) === 1, "one deleted");
      expectData(await tx.listEvents(null, 10), [newer], "what is left");
    });
  });

  return tests;
}
