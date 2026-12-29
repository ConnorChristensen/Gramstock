// The in-memory storage adapter: the nutrition storage port kept in Maps. Nothing survives the process.
// Transactions run one at a time; one that throws changes nothing, since it works on a copy.
import { StorageConflict, StorageNotFound } from "@gramstock/nutrition-contract/storage";
import type { NutritionStorage, NutritionTransaction } from "@gramstock/nutrition-contract/storage";
import { CookRecord } from "@gramstock/nutrition-contract/records";
import type { CookGroupRecord, CookValueRecord, FoodRecord, FoodValueRecord, GroupTagRecord, PersonSettingsRecord, TargetRecord } from "@gramstock/nutrition-contract/records";
import { timestampToMillis } from "@gramstock/shared/dates";
import type { EventRecord } from "@gramstock/shared/events";

/** Every table, a Map from the row's key to the row. Rows are flat (an event's data and a cook's lists aside), so `{ ...row }` copies one. */
interface Tables {
  foods: Map<string, FoodRecord>;
  values: Map<string, FoodValueRecord>;
  cooks: Map<string, CookRecord>;
  cookValues: Map<string, CookValueRecord>;
  cookGroups: Map<string, CookGroupRecord>;
  people: Map<string, PersonSettingsRecord>;
  targets: Map<string, TargetRecord>;
  groupTags: Map<string, GroupTagRecord>;
  events: Map<string, EventRecord>;
}

function copied<Row extends object>(table: ReadonlyMap<string, Row>): Map<string, Row> {
  return new Map(Array.from(table, ([key, row]) => [key, { ...row }]));
}

/** The rows, in the order of their keys. */
function sorted<Row extends object>(table: ReadonlyMap<string, Row>): Row[] {
  return [...table].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, row]) => ({ ...row }));
}

/** Runs a change; a refusal thrown inside arrives as a rejection, as the port promises. */
function done(change: () => void): Promise<void> {
  return Promise.resolve().then(change);
}

function copyOrNull<Row extends object>(row: Row | undefined): Row | null {
  return row === undefined ? null : { ...row };
}

function transactionOver(tables: Tables): NutritionTransaction {
  return {
    getFood: (id) => Promise.resolve(copyOrNull(tables.foods.get(id))),
    insertFood: (row) =>
      done(() => {
        if (tables.foods.has(row.food_id)) {
          throw new StorageConflict("nutrition_food");
        }
        tables.foods.set(row.food_id, { ...row });
      }),
    updateFood: (row) =>
      done(() => {
        if (!tables.foods.has(row.food_id)) {
          throw new StorageNotFound("nutrition_food");
        }
        tables.foods.set(row.food_id, { ...row });
      }),
    listValues: (food) => Promise.resolve(sorted(tables.values).filter((row) => row.food_id === food)),
    setValues: (food, rows) =>
      done(() => {
        for (const [key, row] of tables.values) {
          if (row.food_id === food) {
            tables.values.delete(key);
          }
        }
        for (const row of rows) {
          tables.values.set(`${row.food_id} ${row.nutrient_code}`, { ...row });
        }
      }),

    getCook: (id) =>
      Promise.resolve().then(() => {
        const row = tables.cooks.get(id);
        // Parsing copies the lists too.
        return row === undefined ? null : CookRecord.parse(row);
      }),
    insertCook: (row) =>
      done(() => {
        if (tables.cooks.has(row.cook_id)) {
          throw new StorageConflict("nutrition_cook");
        }
        tables.cooks.set(row.cook_id, CookRecord.parse(row));
      }),
    listCookValues: (cook) => Promise.resolve(sorted(tables.cookValues).filter((row) => row.cook_id === cook)),
    insertCookValues: (rows) =>
      done(() => {
        for (const row of rows) {
          const key = `${row.cook_id} ${row.nutrient_code}`;
          if (tables.cookValues.has(key)) {
            throw new StorageConflict("nutrition_cook_value");
          }
          tables.cookValues.set(key, { ...row });
        }
      }),
    listCookGroups: (cook) => Promise.resolve(sorted(tables.cookGroups).filter((row) => row.cook_id === cook)),
    insertCookGroups: (rows) =>
      done(() => {
        for (const row of rows) {
          const key = `${row.cook_id} ${row.food_group_id}`;
          if (tables.cookGroups.has(key)) {
            throw new StorageConflict("nutrition_cook_group");
          }
          tables.cookGroups.set(key, { ...row });
        }
      }),
    deleteCook: (id) =>
      Promise.resolve().then(() => {
        for (const [key, row] of tables.cookValues) {
          if (row.cook_id === id) {
            tables.cookValues.delete(key);
          }
        }
        for (const [key, row] of tables.cookGroups) {
          if (row.cook_id === id) {
            tables.cookGroups.delete(key);
          }
        }
        return tables.cooks.delete(id);
      }),

    getPersonSettings: (person) => Promise.resolve(copyOrNull(tables.people.get(person))),
    listPersonSettings: () => Promise.resolve(sorted(tables.people)),
    putPersonSettings: (row) => done(() => void tables.people.set(row.person_id, { ...row })),

    listTargets: (person) => Promise.resolve(sorted(tables.targets).filter((row) => row.person_id === person)),
    // The key sorts by nutrient or food group, then kind, then first day.
    putTarget: (row) => done(() => void tables.targets.set(`${row.person_id} ${row.nutrient_code ?? row.food_group_code ?? ""} ${row.kind} ${row.valid_from}`, { ...row })),

    getGroupTag: (food, group) => Promise.resolve(copyOrNull(tables.groupTags.get(`${food} ${group}`))),
    listGroupTags: () => Promise.resolve(sorted(tables.groupTags)),
    putGroupTag: (row) => done(() => void tables.groupTags.set(`${row.food_id} ${row.food_group_code}`, { ...row })),
    deleteGroupTag: (food, group) => Promise.resolve(tables.groupTags.delete(`${food} ${group}`)),

    insertEvent: (row) =>
      done(() => {
        if (tables.events.has(row.id)) {
          throw new StorageConflict("nutrition_event");
        }
        tables.events.set(row.id, { ...row, data: { ...row.data } });
      }),
    listEvents: (after, limit) =>
      Promise.resolve(
        sorted(tables.events)
          .filter((row) => after === null || row.id > after)
          .slice(0, limit)
          .map((row) => ({ ...row, data: { ...row.data } })),
      ),
    deleteEventsBefore: (cutoff) => {
      let deleted = 0;
      for (const [key, row] of tables.events) {
        if (timestampToMillis(row.occurred_at) < timestampToMillis(cutoff)) {
          tables.events.delete(key);
          deleted += 1;
        }
      }
      return Promise.resolve(deleted);
    },
  };
}

/** A new, empty in-memory storage. */
export function createMemoryStorage(): NutritionStorage {
  let tables: Tables = { foods: new Map(), values: new Map(), cooks: new Map(), cookValues: new Map(), cookGroups: new Map(), people: new Map(), targets: new Map(), groupTags: new Map(), events: new Map() };
  // Transactions queue up, so two calls never interleave their reads and writes.
  let queue: Promise<unknown> = Promise.resolve();

  return {
    transaction<Result>(work: (tx: NutritionTransaction) => Promise<Result>): Promise<Result> {
      const run = async (): Promise<Result> => {
        const working: Tables = { foods: copied(tables.foods), values: copied(tables.values), cooks: copied(tables.cooks), cookValues: copied(tables.cookValues), cookGroups: copied(tables.cookGroups), people: copied(tables.people), targets: copied(tables.targets), groupTags: copied(tables.groupTags), events: copied(tables.events) };
        const result = await work(transactionOver(working));
        tables = working; // only reached if `work` didn't throw
        return result;
      };
      const result = queue.then(run, run);
      queue = result.catch(() => undefined);
      return result;
    },
  };
}
