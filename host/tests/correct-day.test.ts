// F10a on the real modules and one SQLite file: a day gone by is corrected in the plan and in what was saved of it,
// stock is never touched unless the meal is logged (F15), and a correction cut short is finished later.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { LocalDate } from "@gramstock/shared/dates";
import { CookId, FoodId, newId, PackageId, PlanEntryId, RecipeId } from "@gramstock/shared/ids";
import { loadConfig } from "../src/config.ts";
import { openDatabase } from "../src/database.ts";
import { DEV_PERSON } from "../src/dev-context.ts";
import { createHost } from "../src/main.ts";

const PAST = "2026-03-05";
let folder = "";
let now = 0;
const opened: Awaited<ReturnType<typeof createHost>>[] = [];
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "gramstock-correct-day-"));
});
afterEach(() => {
  for (const host of opened.splice(0)) {
    host.db.$client.close();
  }
  rmSync(folder, { recursive: true, force: true });
});

async function start(checkpoint?: (at: string) => void, zone = "Europe/London") {
  const config = loadConfig({ GRAMSTOCK_DEV_MODE: "1", DATABASE_URL: `file:${join(folder, "host.sqlite")}`, GRAMSTOCK_DEV_TIME_ZONE: zone });
  const host = await createHost(config, openDatabase(config.databasePath), { lookupBarcode: () => Promise.resolve({ status: "not_found" }) }, checkpoint, () => now);
  opened.push(host);
  return host;
}

type Host = Awaited<ReturnType<typeof start>>;

const send = (host: Host, method: string, path: string, body?: unknown) =>
  host.app.request(path, { method, headers: body === undefined ? {} : { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });

async function ok(host: Host, method: string, path: string, body?: unknown): Promise<unknown> {
  const response = await send(host, method, path, body);
  const text = await response.text();
  const json: unknown = text === "" ? null : JSON.parse(text);
  expect({ path, status: response.status, json: response.status === 200 ? null : json }).toEqual({ path, status: 200, json: null });
  return json;
}

const Week = z.object({ meals: z.array(z.object({ id: z.string(), date: z.string(), updated_at: z.string() })), skips: z.array(z.object({ date: z.string() })) });
const week = async (host: Host) => Week.parse(await ok(host, "GET", `/planner/week?date=${PAST}`));

/** The energy saved of the day for the one person, and the meals they skipped of it. */
async function saved(host: Host) {
  const totals = await host.nutrition.totals(await host.jobContext(), { days: [], past: [LocalDate.parse(PAST)] });
  const energy = totals.days[0]?.values.energy_kcal;
  return [energy === undefined || energy.status === "unknown" ? 0 : energy.range.min, totals.weeks[0]?.skipped_meals ?? 0];
}

const Events = z.array(z.object({ type: z.string() }));
/** Every change stock has published. */
const stockChanges = async (host: Host) => Events.parse(await ok(host, "GET", "/events?limit=500")).filter((event) => event.type.startsWith("stock.")).length;

/** A food of 400 kcal with a package in stock, 100 g of it eaten by the one person on a day now saved. */
async function household(host: Host) {
  const oats = newId(FoodId);
  await ok(host, "POST", "/catalog/foods", { kind: "product", id: oats, name: "Test oats", measure: "g", loose: true });
  await ok(host, "PUT", "/nutrition/settings", { tracking: true, expected_updated_at: null });
  await ok(host, "PUT", `/nutrition/foods/${oats}/values`, { values: [{ code: "energy_kcal", per_100: 400, source: "label" }], expected_updated_at: null });
  await ok(host, "POST", "/stock/packages", { ids: [newId(PackageId)], product_id: oats, amount: 500, date: "2027-06-01" });
  const { slots } = z.object({ slots: z.array(z.object({ id: z.string() })) }).parse(await ok(host, "GET", "/planner/slots"));
  const meal = (grams: number, slot = 0) => ({ id: newId(PlanEntryId), date: PAST, slot_id: slots[slot]?.id, what: { kind: "food", food_id: oats }, portions: [{ person_id: DEV_PERSON, grams, origin: "manual" }] });
  const breakfast = meal(100);
  await ok(host, "POST", "/planner/entries", breakfast);
  now = Date.parse("2026-03-06T12:00:00Z");
  await host.workflows.saveDays(await host.jobContext());
  return { oats, breakfast, meal, slot: (at: number) => slots[at]?.id ?? expect.unreachable("a slot") };
}

async function revalue(host: Host, oats: FoodId, per_100: number) {
  const { updated_at } = z.object({ updated_at: z.string() }).parse(await ok(host, "GET", `/nutrition/foods/${oats}/values`));
  await ok(host, "PUT", `/nutrition/foods/${oats}/values`, { values: [{ code: "energy_kcal", per_100, source: "label" }], expected_updated_at: updated_at });
}

async function begin(checkpoint?: (at: string) => void) {
  now = Date.parse(`${PAST}T12:00:00Z`);
  const host = await start(checkpoint);
  return { host, ...(await household(host)) };
}

test("a corrected meal keeps its saved values, an added one keeps those of the day it was added, and stock stays", async () => {
  const { host, oats, breakfast, meal } = await begin();
  const before = await stockChanges(host);
  await revalue(host, oats, 100);
  const updated_at = (await week(host)).meals[0]?.updated_at;
  const change = { portions: [{ person_id: DEV_PERSON, grams: 200 }], expected_updated_at: updated_at };
  await ok(host, "PUT", `/planner/past-entries/${breakfast.id}`, change);
  await ok(host, "PUT", `/planner/past-entries/${breakfast.id}`, change);
  expect(await saved(host)).toEqual([800, 0]);

  const late = meal(300, 1);
  await ok(host, "POST", "/planner/past-entries", late);
  await ok(host, "POST", "/planner/past-entries", late);
  expect(await saved(host)).toEqual([1100, 0]);
  await revalue(host, oats, 900);
  now = Date.parse("2026-03-07T12:00:00Z");
  await host.workflows.saveDays(await host.jobContext());
  expect(await saved(host)).toEqual([1100, 0]);

  await ok(host, "DELETE", `/planner/past-entries/${breakfast.id}`);
  await ok(host, "DELETE", `/planner/past-entries/${breakfast.id}`);
  expect(await saved(host)).toEqual([300, 0]);
  expect((await week(host)).meals.map((each) => each.id)).toEqual([late.id]);
  expect(await stockChanges(host)).toBe(before);
});

test("a skip added or ended on a saved day changes what it skipped", async () => {
  const { host, meal, slot } = await begin();
  const skip = { date: PAST, slot_id: slot(1), people: [DEV_PERSON] };
  await ok(host, "POST", "/planner/skips", skip);
  await ok(host, "POST", "/planner/skips", skip);
  expect(await saved(host)).toEqual([400, 1]);
  await ok(host, "POST", "/planner/skips/undo", skip);
  expect(await saved(host)).toEqual([400, 0]);
  await ok(host, "POST", "/planner/skips", skip);
  await ok(host, "POST", "/planner/past-entries", meal(50, 1));
  expect(await saved(host)).toEqual([600, 0]);
});

test("a day still to come isn't corrected, and nothing is written", async () => {
  const { host, meal } = await begin();
  const response = await send(host, "POST", "/planner/past-entries", { ...meal(100), date: "2026-03-06" });
  expect([response.status, z.object({ data: z.object({ code: z.string() }) }).parse(await response.json()).data.code]).toEqual([422, "day_not_past"]);
  expect((await week(host)).meals).toHaveLength(1);
});

/** F15: a meal logged by name of 200 g of the food, all eaten, on a day and in a slot. */
function toast(food_id: FoodId, date: string, slot_id: string) {
  return {
    id: newId(CookId),
    recipe_id: newId(RecipeId),
    output_food_id: newId(FoodId),
    name: "Test Porridge",
    made_g: 200,
    eaten_g: 200,
    used: [{ food_id, amount: 200 }],
    meal: { entry_id: newId(PlanEntryId), eaten: [{ person_id: DEV_PERSON, grams: 200 }], add: { date, slot_id } },
    leftovers: null,
  };
}

const Packages = z.array(z.object({ remaining: z.number() }));
const inStock = async (host: Host, food: FoodId) => Packages.parse(await ok(host, "GET", `/stock/packages?product_id=${food}`)).map((row) => row.remaining);

test("F15: a meal logged for an earlier day comes out of stock now and counts there with today's values, until undone", async () => {
  const { host, oats, slot } = await begin();
  await revalue(host, oats, 100);
  const request = toast(oats, PAST, slot(1));
  await ok(host, "POST", "/recipes/meals", request);
  await ok(host, "POST", "/recipes/meals", request);
  // The breakfast keeps the 400 kcal it was saved with.
  expect(await saved(host)).toEqual([600, 0]);
  expect((await week(host)).meals.map((meal) => meal.date)).toEqual([PAST, PAST]);
  expect(await inStock(host, oats)).toEqual([300]);

  await ok(host, "POST", `/recipes/cooks/${request.id}/undo`);
  expect(await saved(host)).toEqual([400, 0]);
  expect((await week(host)).meals).toHaveLength(1);
  expect(await inStock(host, oats)).toEqual([500]);
});

test("F15: a meal goes six days back and no further, counted from the household's day", async () => {
  now = Date.parse(`${PAST}T00:00:00Z`);
  const host = await start(undefined, "Pacific/Auckland");
  const { oats, slot } = await household(host);
  // Here it is already 12 March, while it is still the 11th in UTC and further west.
  now = Date.parse("2026-03-11T12:00:00Z");
  const refused = await send(host, "POST", "/recipes/meals", toast(oats, PAST, slot(1)));
  expect(z.object({ data: z.object({ code: z.string(), reason: z.string() }) }).parse(await refused.json()).data).toEqual({ code: "meal_refused", reason: "day_too_old" });
  expect(await inStock(host, oats)).toEqual([500]);
  await ok(host, "POST", "/recipes/meals", toast(oats, "2026-03-06", slot(1)));
  expect(await inStock(host, oats)).toEqual([300]);
});

for (const point of ["saved", "edit: worked", "edit: noted", "correct: worked", "correct: noted"]) {
  test(`a correction stopped at "${point}" is finished at the next start, once`, async () => {
    let stop = false;
    const { host, meal } = await begin((at) => {
      if (stop && at === point) {
        throw new Error("stopped");
      }
    });
    stop = true;
    const silence = console.error;
    console.error = () => undefined;
    try {
      expect((await send(host, "POST", "/planner/past-entries", meal(300, 1))).status).toBe(500);
    } finally {
      console.error = silence;
    }
    const again = await start();
    await again.workflows.resume("all");
    await again.workflows.resume("all");
    expect((await week(again)).meals).toHaveLength(2);
    expect(await saved(again)).toEqual([1600, 0]);
  });
}
