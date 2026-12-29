// F10 on the real modules and one SQLite file: each day is saved once it has ended in the household's time zone,
// however long the host was off and wherever it was stopped, and a cooked batch's values outlive it only while a
// meal or a package may still need them.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { LocalDate } from "@gramstock/shared/dates";
import { CookId, FoodId, MovementId, newId, PackageId, PlanEntryId, RecipeId, RecipeIngredientId, RecipeStepId } from "@gramstock/shared/ids";
import { loadConfig } from "../src/config.ts";
import { openDatabase } from "../src/database.ts";
import { DEV_PERSON } from "../src/dev-context.ts";
import { createHost } from "../src/main.ts";

let folder = "";
let now = 0;
const opened: Awaited<ReturnType<typeof createHost>>[] = [];
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "gramstock-day-end-"));
});
afterEach(() => {
  for (const host of opened.splice(0)) {
    host.db.$client.close();
  }
  rmSync(folder, { recursive: true, force: true });
});

const at = (instant: string) => {
  now = Date.parse(instant);
};

async function start(zone = "Europe/London", checkpoint?: (at: string) => void) {
  const config = loadConfig({ GRAMSTOCK_DEV_MODE: "1", DATABASE_URL: `file:${join(folder, "host.sqlite")}`, GRAMSTOCK_DEV_TIME_ZONE: zone });
  const host = await createHost(config, openDatabase(config.databasePath), { lookupBarcode: () => Promise.resolve({ status: "not_found" }) }, checkpoint, () => now);
  opened.push(host);
  return host;
}

type Host = Awaited<ReturnType<typeof start>>;

async function ok(host: Host, method: string, path: string, body?: unknown): Promise<unknown> {
  const response = await host.app.request(path, { method, headers: body === undefined ? {} : { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await response.text();
  const json: unknown = text === "" ? null : JSON.parse(text);
  expect({ path, status: response.status, json: response.status === 200 ? null : json }).toEqual({ path, status: 200, json: null });
  return json;
}

const save = async (host: Host) => host.workflows.saveDays(await host.contextOf());

/** Which of these days are saved for the one person there is, with the energy of each. */
async function saved(host: Host, past: readonly string[]) {
  const totals = await host.nutrition.totals(await host.contextOf(), { days: [], past: past.map((date) => LocalDate.parse(date)) });
  return totals.days.map((day) => {
    const energy = day.values.energy_kcal;
    return [String(day.date), energy.status === "unknown" ? null : energy.range.min];
  });
}

/** Nutrition on for the one person, a food of 400 kcal, and a way to put some of it on the plan. */
async function household(host: Host) {
  const oats = newId(FoodId);
  await ok(host, "POST", "/catalog/foods", { kind: "product", id: oats, name: "Test oats", measure: "g", loose: true });
  await ok(host, "PUT", "/nutrition/settings", { tracking: true, expected_updated_at: null });
  await ok(host, "PUT", `/nutrition/foods/${oats}/values`, { values: [{ code: "energy_kcal", per_100: 400, source: "label" }], expected_updated_at: null });
  return oats;
}

async function slot(host: Host): Promise<string> {
  const { slots } = z.object({ slots: z.array(z.object({ id: z.string() })) }).parse(await ok(host, "GET", "/planner/slots"));
  return slots[0]?.id ?? expect.unreachable("a slot");
}

async function eats(host: Host, date: string, what: object, grams: number): Promise<PlanEntryId> {
  const id = newId(PlanEntryId);
  await ok(host, "POST", "/planner/entries", { id, date, slot_id: await slot(host), what, portions: [{ person_id: DEV_PERSON, grams, origin: "manual" }] });
  return id;
}

for (const [zone, before, after] of [
  // UTC+13 then: the day ends at 11:00 UTC on itself.
  ["Pacific/Auckland", "2026-03-05T10:59:00Z", "2026-03-05T11:01:00Z"],
  // UTC-10: the day ends at 10:00 UTC on the day after.
  ["Pacific/Honolulu", "2026-03-06T09:59:00Z", "2026-03-06T10:01:00Z"],
] as const) {
  test(`a day is saved once it has ended in ${zone}`, async () => {
    at(zone === "Pacific/Auckland" ? "2026-03-04T23:00:00Z" : "2026-03-05T20:00:00Z");
    const host = await start(zone);
    const oats = await household(host);
    await eats(host, "2026-03-05", { kind: "food", food_id: oats }, 100);
    at(before);
    await save(host);
    expect(await saved(host, ["2026-03-05"])).toEqual([]);
    at(after);
    await save(host);
    expect(await saved(host, ["2026-03-05"])).toEqual([["2026-03-05", 400]]);
  });
}

test("the day the clocks go forward is saved at its own midnight", async () => {
  at("2026-03-29T12:00:00Z");
  const host = await start();
  const oats = await household(host);
  await eats(host, "2026-03-29", { kind: "food", food_id: oats }, 100);
  at("2026-03-29T22:59:00Z");
  await save(host);
  expect(await saved(host, ["2026-03-29"])).toEqual([]);
  // 00:01 the next day, an hour ahead of UTC.
  at("2026-03-29T23:01:00Z");
  await save(host);
  expect(await saved(host, ["2026-03-29"])).toEqual([["2026-03-29", 400]]);
});

test("days missed while the host was off are saved at the next start, and keep what was so then", async () => {
  at("2026-03-05T12:00:00Z");
  const first = await start();
  const oats = await household(first);
  for (const [date, grams] of [["2026-03-05", 100], ["2026-03-06", 200], ["2026-03-07", 300]] as const) {
    await eats(first, date, { kind: "food", food_id: oats }, grams);
  }
  first.db.$client.close();
  opened.pop();

  at("2026-03-08T12:00:00Z");
  const host = await start();
  await save(host);
  const days = ["2026-03-05", "2026-03-06", "2026-03-07"];
  expect(await saved(host, days)).toEqual([["2026-03-05", 400], ["2026-03-06", 800], ["2026-03-07", 1200]]);

  // Saved once: a value corrected afterwards changes none of them.
  const { updated_at } = z.object({ updated_at: z.string() }).parse(await ok(host, "GET", `/nutrition/foods/${oats}/values`));
  await ok(host, "PUT", `/nutrition/foods/${oats}/values`, { values: [{ code: "energy_kcal", per_100: 100, source: "label" }], expected_updated_at: updated_at });
  await save(host);
  expect(await saved(host, days)).toEqual([["2026-03-05", 400], ["2026-03-06", 800], ["2026-03-07", 1200]]);
});

test("no day before saving was installed is saved, and another start doesn't move that day", async () => {
  at("2026-02-01T12:00:00Z");
  const first = await start();
  const oats = await household(first);
  await eats(first, "2026-02-01", { kind: "food", food_id: oats }, 100);
  // As an installation from before days were saved is: nutrition on for weeks, and no day noted to save from.
  first.db.$client.run("delete from nutrition_household_settings");
  at("2026-03-05T12:00:00Z");
  const second = await start();
  await eats(second, "2026-03-05", { kind: "food", food_id: oats }, 100);
  at("2026-03-06T12:00:00Z");
  const third = await start();
  await save(third);
  expect(await saved(third, ["2026-02-01", "2026-03-04", "2026-03-05"])).toEqual([["2026-03-05", 400]]);
});

const steps = ["settle", "snapshot", "forget_cooks"];
for (const point of ["saved", ...steps.flatMap((step) => [`${step}: worked`, `${step}: noted`])]) {
  test(`saving a day stopped at "${point}" is finished later, once`, async () => {
    at("2026-03-05T12:00:00Z");
    let stopping = true;
    const first = await start("Europe/London", (reached) => {
      if (stopping && reached === point) {
        throw new Error("the host stops here");
      }
    });
    const oats = await household(first);
    await eats(first, "2026-03-05", { kind: "food", food_id: oats }, 100);
    at("2026-03-06T12:00:00Z");
    const silenced = console.error;
    console.error = () => undefined;
    try {
      await save(first).catch(() => undefined);
    } finally {
      console.error = silenced;
    }
    stopping = false;
    const second = await start();
    await second.workflows.resume("all");
    await save(second);
    expect(await saved(second, ["2026-03-05"])).toEqual([["2026-03-05", 400]]);
  });
}

/** A recipe of beans with values, cooked for a meal of the day. */
async function cooked(host: Host, date: string) {
  const beans = newId(FoodId);
  await ok(host, "POST", "/catalog/foods", { kind: "product", id: beans, name: "Test Beans", measure: "g", loose: true });
  await ok(host, "PUT", `/nutrition/foods/${beans}/values`, { values: [{ code: "energy_kcal", per_100: 100, source: "label" }], expected_updated_at: null });
  await ok(host, "POST", "/stock/packages", { ids: [newId(PackageId)], product_id: beans, amount: 1000, date: "2027-06-01" });
  const [recipe, dish, step] = [newId(RecipeId), newId(FoodId), newId(RecipeStepId)];
  await ok(host, "POST", "/recipes", { id: recipe, output_food_id: dish, name: "Test Chili", type: "main", steps: [{ id: step, text: "Simmer." }], ingredients: [{ id: newId(RecipeIngredientId), step_id: step, food_id: beans, amount: 500 }] });
  const entry = await eats(host, date, { kind: "cook", recipe_id: recipe }, 250);
  const plan = z.object({ stock: z.object({ packages: z.array(z.object({ package: z.object({ id: PackageId, updated_at: z.string() }), amount: z.number() })) }) }).parse(await ok(host, "POST", `/recipes/${recipe}/cook-plan`, {}));
  const [cook, leftovers] = [newId(CookId), newId(PackageId)];
  await ok(host, "POST", "/recipes/cooks", {
    id: cook,
    recipe_id: recipe,
    made_g: 500,
    eaten_g: 250,
    meal: { entry_id: entry, eaten: [{ person_id: DEV_PERSON, grams: 250 }] },
    save_finished_weight: true,
    deductions: plan.stock.packages.map((row) => ({ package_id: row.package.id, amount: row.amount, expected_updated_at: row.package.updated_at })),
    shortfalls: [],
    leftovers: { package_id: leftovers, frozen: false, date: "2026-03-09", date_is_default: false },
  });
  return { cook, recipe, entry, leftovers, beans };
}

const keptCooks = async (host: Host) => (await host.nutrition.listCooks(await host.contextOf())).cook_ids;

test("E4: a batch's values are kept while a meal to come eats it or a package of it is left", async () => {
  at("2026-03-05T12:00:00Z");
  const host = await start();
  await household(host);
  const { cook, leftovers } = await cooked(host, "2026-03-05");
  const { meals } = z.object({ meals: z.array(z.object({ dish_id: z.string() })) }).parse(await ok(host, "GET", "/planner/week"));
  await eats(host, "2026-03-07", { kind: "from_batch", batch_dish_id: meals[0]?.dish_id }, 250);

  at("2026-03-06T12:00:00Z");
  await save(host);
  expect(await saved(host, ["2026-03-05"])).toEqual([["2026-03-05", 250]]);
  expect(await keptCooks(host)).toEqual([cook]);
  at("2026-03-07T12:00:00Z");
  await save(host);
  expect(await keptCooks(host)).toEqual([cook]);
  at("2026-03-08T12:00:00Z");
  await save(host);
  // No meal is left that eats it, but the package is.
  expect(await keptCooks(host)).toEqual([cook]);
  await ok(host, "POST", `/stock/packages/${leftovers}/remove`, { movement_id: newId(MovementId), removed_as: "used_up" });
  at("2026-03-09T12:00:00Z");
  await save(host);
  expect(await keptCooks(host)).toEqual([]);
});

test("F10: a forgotten meal eaten or cooked after its day changes how much was eaten, and no values", async () => {
  at("2026-03-05T12:00:00Z");
  const host = await start();
  const oats = await household(host);
  const bar = await eats(host, "2026-03-05", { kind: "food", food_id: oats }, 100);
  const { recipe, beans } = await cooked(host, "2026-03-05");
  const forgotten = await eats(host, "2026-03-05", { kind: "cook", recipe_id: recipe }, 100);
  at("2026-03-06T12:00:00Z");
  await save(host);
  // 400 kcal of oats and 250 g and 100 g of chili at 100 kcal.
  expect(await saved(host, ["2026-03-05"])).toEqual([["2026-03-05", 750]]);

  const { updated_at } = z.object({ updated_at: z.string() }).parse(await ok(host, "GET", `/nutrition/foods/${oats}/values`));
  await ok(host, "PUT", `/nutrition/foods/${oats}/values`, { values: [{ code: "energy_kcal", per_100: 899, source: "label" }], expected_updated_at: updated_at });
  await ok(host, "POST", "/stock/packages", { ids: [newId(PackageId)], product_id: oats, amount: 500, date: "2027-06-01" });
  await ok(host, "POST", `/planner/entries/${bar}/eat`, { eaten_id: newId(CookId), without: [], past_date_ok: [] });
  expect(await saved(host, ["2026-03-05"])).toEqual([["2026-03-05", 750]]);

  await ok(host, "POST", "/recipes/cooks", { id: newId(CookId), recipe_id: recipe, made_g: 300, eaten_g: 300, meal: { entry_id: forgotten, eaten: [{ person_id: DEV_PERSON, grams: 300 }] }, save_finished_weight: false, deductions: [], shortfalls: [{ food_id: beans, amount: 300 }], leftovers: null });
  // 200 g more of the chili, valued as the day saved it.
  expect(await saved(host, ["2026-03-05"])).toEqual([["2026-03-05", 950]]);
});
