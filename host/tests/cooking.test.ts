// The cook and undo workflows over HTTP, on the real modules and one SQLite file (ERD section 12): what a cook
// does to stock, what is refused with nothing written, and that stopping the host anywhere in a workflow and
// starting it again ends as if it had not stopped.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { CookId, FoodId, newId, PackageId, PlanEntryId, RecipeId, RecipeIngredientId, RecipeStepId } from "@gramstock/shared/ids";
import { loadConfig } from "../src/config.ts";
import { openDatabase } from "../src/database.ts";
import { DEV_PERSON } from "../src/dev-context.ts";
import { createHost } from "../src/main.ts";

let folder = "";
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "gramstock-cooking-"));
});
afterEach(() => {
  rmSync(folder, { recursive: true, force: true });
});

const configFor = (name: string) => loadConfig({ GRAMSTOCK_DEV_MODE: "1", DATABASE_URL: `file:${join(folder, name)}`, GRAMSTOCK_DEV_TIME_ZONE: "Europe/London" });

type Host = Awaited<ReturnType<typeof createHost>>;

async function hostOn(name: string, checkpoint?: (at: string) => void): Promise<Host> {
  const config = configFor(name);
  return createHost(config, openDatabase(config.databasePath), { lookupBarcode: () => Promise.resolve({ status: "not_found" }) }, checkpoint);
}

async function call(host: Host, method: string, path: string, body?: unknown) {
  const response = await host.app.request(path, {
    method,
    headers: body === undefined ? {} : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  const json: unknown = text === "" ? null : JSON.parse(text);
  return { status: response.status, json };
}

async function ok(host: Host, method: string, path: string, body?: unknown): Promise<unknown> {
  const response = await call(host, method, path, body);
  expect({ path, status: response.status, json: response.status === 200 ? null : response.json }).toEqual({ path, status: 200, json: null });
  return response.json;
}

const Refused = z.object({ data: z.object({ code: z.string(), refusal: z.object({ code: z.string() }).loose().optional() }).loose() });

const Plan = z.object({
  stock: z.object({
    packages: z.array(z.object({ package: z.object({ id: PackageId, updated_at: z.string() }), amount: z.number() })),
    shortfalls: z.array(z.object({ food_id: FoodId, amount: z.number() })),
  }),
});

const Packages = z.array(z.object({ product_id: FoodId, remaining: z.number(), opened_at: z.string().nullable(), frozen: z.boolean(), date: z.string().nullable(), date_origin: z.string(), cook_id: CookId.nullable(), removed_at: z.string().nullable() }));

/** A chili of 400 g of beans and 100 g of rice, with 500 g of each in stock, and the confirmation of cooking it. */
async function kitchen(host: Host) {
  const [beans, rice] = [newId(FoodId), newId(FoodId)];
  for (const [id, name] of [[beans, "Test Beans"], [rice, "Test Rice"]] as const) {
    await ok(host, "POST", "/catalog/foods", { kind: "product", id, name, measure: "g", package_size: 500 });
    await ok(host, "PUT", `/stock/foods/${id}/shelf-life`, { expected_updated_at: null, date_type: "best_before" });
    await ok(host, "POST", "/stock/packages", { ids: [newId(PackageId)], product_id: id, date: "2027-06-01" });
  }
  const [recipe, dish, step] = [newId(RecipeId), newId(FoodId), newId(RecipeStepId)];
  await ok(host, "POST", "/recipes", {
    id: recipe,
    output_food_id: dish,
    name: "Test Chili",
    steps: [{ id: step, text: "Simmer." }],
    ingredients: [
      { id: newId(RecipeIngredientId), step_id: step, food_id: beans, amount: 400 },
      { id: newId(RecipeIngredientId), step_id: step, food_id: rice, amount: 100 },
    ],
  });
  await ok(host, "PUT", `/stock/foods/${dish}/shelf-life`, { expected_updated_at: null, date_type: "best_before", frozen_days: 90 });
  const plan = Plan.parse(await ok(host, "GET", `/recipes/${recipe}/cook-plan`));
  const request = {
    id: newId(CookId),
    recipe_id: recipe,
    made_g: 500,
    eaten_g: 200,
    save_finished_weight: true,
    deductions: plan.stock.packages.map((entry) => ({ package_id: entry.package.id, amount: entry.amount, expected_updated_at: entry.package.updated_at })),
    shortfalls: plan.stock.shortfalls,
    leftovers: { package_id: newId(PackageId), frozen: true, date: "2027-03-01", date_is_default: true },
  };
  return { beans, rice, dish, recipe, request };
}

/** Stock and the recipe as a person sees them, without IDs and times that differ from run to run. */
async function seen(host: Host, made: Awaited<ReturnType<typeof kitchen>>) {
  const names = new Map([[made.beans, "beans"], [made.rice, "rice"], [made.dish, "chili"]]);
  const packages = Packages.parse(await ok(host, "GET", "/stock/packages?include_removed=true"));
  const view = z.object({ finished: z.object({ weight_g: z.number(), estimated: z.boolean() }), last_cook: z.object({ batch_g: z.number() }).nullable() }).parse(await ok(host, "GET", `/recipes/${made.recipe}`));
  return {
    stock: packages
      .map((row) => ({ food: names.get(row.product_id), remaining: row.remaining, opened: row.opened_at !== null, frozen: row.frozen, date: row.date, origin: row.date_origin, cooked: row.cook_id !== null, gone: row.removed_at !== null }))
      .toSorted((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1)),
    weight: view.finished,
    lastCooked: view.last_cook?.batch_g ?? null,
  };
}

test("F8: cooking takes the ingredients out, records the cook and keeps the leftovers, once however often it is sent", async () => {
  const host = await hostOn("cook.sqlite");
  const made = await kitchen(host);
  const before = await seen(host, made);
  await ok(host, "POST", "/recipes/cooks", made.request);
  const after = await seen(host, made);
  expect(after.stock).toEqual([
    { food: "beans", remaining: 100, opened: true, frozen: false, date: "2027-06-01", origin: "printed", cooked: false, gone: false },
    { food: "chili", remaining: 300, opened: false, frozen: true, date: "2027-03-01", origin: "default", cooked: true, gone: false },
    { food: "rice", remaining: 400, opened: true, frozen: false, date: "2027-06-01", origin: "printed", cooked: false, gone: false },
  ]);
  expect([after.weight, after.lastCooked]).toEqual([{ weight_g: 500, estimated: false }, 500]);

  await ok(host, "POST", "/recipes/cooks", made.request);
  expect(await seen(host, made)).toEqual(after);
  const changed = await call(host, "POST", "/recipes/cooks", { ...made.request, eaten_g: 100 });
  expect(Refused.parse(changed.json).data.code).toBe("id_in_use");

  // F8a: undone, stock is as before; the weight that was saved stays.
  expect(await ok(host, "GET", `/recipes/cooks/${made.request.id}/undo`)).toEqual({ blocked: null });
  await ok(host, "POST", `/recipes/cooks/${made.request.id}/undo`);
  await ok(host, "POST", `/recipes/cooks/${made.request.id}/undo`);
  const undone = await seen(host, made);
  expect(undone.stock.filter((row) => !row.gone)).toEqual(before.stock);
  expect(undone.lastCooked).toBeNull();
});

test("a refused cook writes nothing, and the same ID can be confirmed again", async () => {
  const host = await hostOn("refused.sqlite");
  const made = await kitchen(host);
  const before = await seen(host, made);
  const stale = made.request.deductions.map((entry) => ({ ...entry, expected_updated_at: "2020-01-01T00:00:00.000Z" }));
  const refused = await call(host, "POST", "/recipes/cooks", { ...made.request, deductions: stale });
  expect([refused.status, Refused.parse(refused.json).data.refusal?.code]).toEqual([409, "package_changed_since_read"]);
  expect(await seen(host, made)).toEqual(before);
  await ok(host, "POST", "/recipes/cooks", made.request);
});

test("F8a: once the leftovers are used, undo is refused with the reason and changes nothing", async () => {
  const host = await hostOn("touched.sqlite");
  const made = await kitchen(host);
  await ok(host, "POST", "/recipes/cooks", made.request);
  await ok(host, "POST", `/stock/packages/${made.request.leftovers.package_id}/thaw`, { movement_id: newId(PackageId) });
  const after = await seen(host, made);
  const check = z.object({ blocked: z.object({ code: z.string() }).loose() }).parse(await ok(host, "GET", `/recipes/cooks/${made.request.id}/undo`));
  expect(check.blocked.code).toBe("cook_leftovers_touched");
  const refused = await call(host, "POST", `/recipes/cooks/${made.request.id}/undo`);
  expect(Refused.parse(refused.json).data.refusal?.code).toBe("cook_leftovers_touched");
  expect(await seen(host, made)).toEqual(after);
});

const points = (steps: readonly string[]) => ["saved", ...steps.flatMap((step) => [`${step}: worked`, `${step}: noted`])];

/** Runs one call that the host stops partway through, then starts a new host on the same file and lets it finish. */
async function stoppedAt(name: string, at: string, set: (host: Host) => Promise<() => Promise<unknown>>): Promise<Host> {
  let stopping = false;
  const first = await hostOn(name, (reached) => {
    if (stopping && reached === at) {
      throw new Error("the host stops here");
    }
  });
  const act = await set(first);
  stopping = true;
  const silenced = console.error;
  console.error = () => undefined;
  try {
    await act();
  } finally {
    console.error = silenced;
  }
  first.db.$client.close();
  const second = await hostOn(name);
  await second.workflows.resume("all");
  return second;
}

for (const at of points(["deduct", "record", "leftovers", "plan"])) {
  test(`a cook stopped at "${at}" is finished at the next start`, async () => {
    const whole = await hostOn("whole.sqlite");
    const reference = await kitchen(whole);
    await ok(whole, "POST", "/recipes/cooks", reference.request);

    let made: Awaited<ReturnType<typeof kitchen>> | undefined;
    const host = await stoppedAt("stopped.sqlite", at, async (first) => {
      made = await kitchen(first);
      const { request } = made;
      return async () => {
        expect((await call(first, "POST", "/recipes/cooks", request)).status).toBe(500);
      };
    });
    if (made === undefined) {
      throw new Error("nothing was set up");
    }
    expect(await seen(host, made)).toEqual(await seen(whole, reference));
    // And sending it again changes nothing.
    await ok(host, "POST", "/recipes/cooks", made.request);
    expect(await seen(host, made)).toEqual(await seen(whole, reference));
  });
}

for (const at of points(["restore", "unplan", "mark_undone"])) {
  test(`an undo stopped at "${at}" is finished at the next start`, async () => {
    const whole = await hostOn("whole.sqlite");
    const reference = await kitchen(whole);
    await ok(whole, "POST", "/recipes/cooks", reference.request);
    await ok(whole, "POST", `/recipes/cooks/${reference.request.id}/undo`);

    let made: Awaited<ReturnType<typeof kitchen>> | undefined;
    const host = await stoppedAt("stopped.sqlite", at, async (first) => {
      made = await kitchen(first);
      const { request } = made;
      await ok(first, "POST", "/recipes/cooks", request);
      return async () => {
        expect((await call(first, "POST", `/recipes/cooks/${request.id}/undo`)).status).toBe(500);
      };
    });
    if (made === undefined) {
      throw new Error("nothing was set up");
    }
    expect(await seen(host, made)).toEqual(await seen(whole, reference));
  });
}

test("D7a: a package past its date is refused until it is confirmed, and can be left out of the plan", async () => {
  const host = await hostOn("past.sqlite");
  const made = await kitchen(host);
  const old = newId(PackageId);
  await ok(host, "POST", "/stock/packages", { ids: [old], product_id: made.beans, date: "2020-01-01" });
  const planOf = async (query: string) => Plan.parse(await ok(host, "GET", `/recipes/${made.recipe}/cook-plan?target_g=1000${query}`));
  // 800 g of beans for a double batch: 500 in date, the rest from the old package.
  const entry = (await planOf("")).stock.packages.find((row) => row.package.id === old);
  expect(entry?.amount).toBe(300);
  const declined = await planOf(`&without[]=${old}`);
  expect(declined.stock.packages.some((row) => row.package.id === old)).toBe(false);
  expect(declined.stock.shortfalls).toEqual([{ food_id: made.beans, amount: 300 }]);

  const request = { ...made.request, deductions: [{ package_id: old, amount: 300, expected_updated_at: entry?.package.updated_at }] };
  const refused = await call(host, "POST", "/recipes/cooks", request);
  expect(Refused.parse(refused.json).data.refusal?.code).toBe("package_past_date");
  await ok(host, "POST", "/recipes/cooks", { ...request, past_date_ok: [old] });
  expect((await seen(host, made)).stock.some((row) => row.date === "2020-01-01" && row.remaining === 200)).toBe(true);
});

const Week = z.object({ today: z.string(), meals: z.array(z.object({ id: PlanEntryId, done: z.boolean(), portions: z.array(z.object({ grams: z.number() })) })) });

/** The kitchen with a chili planned for today at 200 g, and 100 g of its leftovers for tomorrow. */
async function planned(host: Host) {
  const made = await kitchen(host);
  const { slots } = z.object({ slots: z.array(z.object({ id: z.string() })) }).parse(await ok(host, "GET", "/planner/slots"));
  const { today } = Week.parse(await ok(host, "GET", "/planner/week"));
  const tomorrow = new Date(Date.parse(`${today}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  const [meal, leftover] = [newId(PlanEntryId), newId(PlanEntryId)];
  const portions = (grams: number) => [{ person_id: DEV_PERSON, grams, origin: "manual" }];
  await ok(host, "POST", "/planner/entries", { id: meal, date: today, slot_id: slots[1]?.id, what: { kind: "cook", recipe_id: made.recipe }, portions: portions(250) });
  const { dish_id } = z.object({ meals: z.array(z.object({ dish_id: z.string() })) }).parse(await ok(host, "GET", "/planner/week")).meals[0] ?? { dish_id: "" };
  await ok(host, "POST", "/planner/entries", { id: leftover, date: tomorrow, slot_id: slots[1]?.id, what: { kind: "from_batch", batch_dish_id: dish_id }, portions: portions(100) });
  const request = { ...made.request, meal: { entry_id: meal, eaten: [{ person_id: DEV_PERSON, grams: 200 }] } };
  const eat = { eaten_id: newId(CookId) };
  return { ...made, request, today, tomorrow, meal, leftover, eat };
}

/** The meals of the plan, whether each is done and its grams, in the order they are eaten. */
async function meals(host: Host, made: Awaited<ReturnType<typeof planned>>) {
  const all = [...Week.parse(await ok(host, "GET", `/planner/week?date=${made.today}`)).meals];
  if (!all.some((row) => row.id === made.leftover)) {
    all.push(...Week.parse(await ok(host, "GET", `/planner/week?date=${made.tomorrow}`)).meals);
  }
  return [made.meal, made.leftover].map((id) => {
    const row = all.find((candidate) => candidate.id === id);
    return [row?.done, row?.portions.map((portion) => portion.grams)];
  });
}

/** Stock and the plan together. */
const state = async (host: Host, made: Awaited<ReturnType<typeof planned>>) => ({ ...(await seen(host, made)), meals: await meals(host, made) });

test("F8, F8a: a planned meal is cooked with who ate, its leftovers eaten, and both undone in turn", async () => {
  const host = await hostOn("meal.sqlite");
  const made = await planned(host);
  const before = await state(host, made);
  const early = await call(host, "POST", `/planner/entries/${made.leftover}/eat`, made.eat);
  expect(Refused.parse(early.json).data.code).toBe("batch_not_cooked");
  const wrong = await call(host, "POST", "/recipes/cooks", { ...made.request, eaten_g: 150 });
  expect(Refused.parse(wrong.json).data.code).toBe("invalid_input");

  await ok(host, "POST", "/recipes/cooks", made.request);
  const cooked = await state(host, made);
  expect(cooked.meals).toEqual([[true, [200]], [false, [100]]]);
  const again = await call(host, "POST", "/recipes/cooks", { ...made.request, id: newId(CookId) });
  expect(again.status).not.toBe(200);
  expect(await state(host, made)).toEqual(cooked);

  await ok(host, "POST", `/planner/entries/${made.leftover}/eat`, made.eat);
  await ok(host, "POST", `/planner/entries/${made.leftover}/eat`, made.eat);
  const eaten = await state(host, made);
  expect(eaten.meals).toEqual([[true, [200]], [true, [100]]]);
  expect(eaten.stock.find((row) => row.food === "chili")?.remaining).toBe(200);
  // The leftovers are used, so the cook stays until eating them is undone.
  const blocked = await call(host, "POST", `/recipes/cooks/${made.request.id}/undo`);
  expect(Refused.parse(blocked.json).data.refusal?.code).toBe("cook_leftovers_touched");

  expect(await ok(host, "GET", `/planner/entries/${made.leftover}/eat/undo`)).toEqual({ blocked: null });
  await ok(host, "POST", `/planner/entries/${made.leftover}/eat/undo`);
  await ok(host, "POST", `/planner/entries/${made.leftover}/eat/undo`);
  expect(await state(host, made)).toEqual(cooked);
  // Eaten again under a new ID, it is taken again.
  await ok(host, "POST", `/planner/entries/${made.leftover}/eat`, { eaten_id: newId(CookId) });
  expect(await state(host, made)).toEqual(eaten);
  await ok(host, "POST", `/planner/entries/${made.leftover}/eat/undo`);

  await ok(host, "POST", `/recipes/cooks/${made.request.id}/undo`);
  const undone = await state(host, made);
  expect(undone.stock.filter((row) => !row.gone)).toEqual(before.stock);
  expect(undone.meals).toEqual([[false, [200]], [false, [100]]]);
});

test("D7a: eating a food past its date is refused until the person agrees to it", async () => {
  const host = await hostOn("eat-past.sqlite");
  const made = await planned(host);
  const bar = newId(FoodId);
  const old = newId(PackageId);
  await ok(host, "POST", "/catalog/foods", { kind: "product", id: bar, name: "Test Bar", measure: "g", package_size: 100 });
  await ok(host, "PUT", `/stock/foods/${bar}/shelf-life`, { expected_updated_at: null, date_type: "best_before" });
  await ok(host, "POST", "/stock/packages", { ids: [old], product_id: bar, date: "2020-01-01" });
  const { slots } = z.object({ slots: z.array(z.object({ id: z.string() })) }).parse(await ok(host, "GET", "/planner/slots"));
  const entry = newId(PlanEntryId);
  await ok(host, "POST", "/planner/entries", { id: entry, date: made.today, slot_id: slots[3]?.id, what: { kind: "food", food_id: bar }, portions: [{ person_id: DEV_PERSON, grams: 30, origin: "manual" }] });
  const plan = z.object({ packages: z.array(z.object({ package_id: PackageId, amount: z.number(), past: z.string().nullable() })) });
  expect(plan.parse(await ok(host, "GET", `/planner/entries/${entry}/eat-plan`)).packages).toEqual([{ package_id: old, amount: 30, past: "overdue" }]);
  const eaten_id = newId(CookId);
  const refused = await call(host, "POST", `/planner/entries/${entry}/eat`, { eaten_id });
  expect(Refused.parse(refused.json).data.code).toBe("past_date");
  expect(plan.parse(await ok(host, "GET", `/planner/entries/${entry}/eat-plan?without[]=${old}`)).packages).toEqual([]);
  await ok(host, "POST", `/planner/entries/${entry}/eat`, { eaten_id, past_date_ok: [old] });
  const left = z.array(z.object({ remaining: z.number() })).parse(await ok(host, "GET", `/stock/packages?product_id=${bar}`));
  expect(left).toEqual([{ remaining: 70 }]);
});

/** A planned meal taken to where `act` starts, stopped at `at` and finished by the next host: it ends as a host that wasn't stopped. */
async function sameAsWhole(at: string, before: (host: Host, made: Awaited<ReturnType<typeof planned>>) => Promise<unknown>, act: (made: Awaited<ReturnType<typeof planned>>) => [string, unknown?]) {
  const whole = await hostOn("whole.sqlite");
  const reference = await planned(whole);
  await before(whole, reference);
  await ok(whole, "POST", ...act(reference));

  let made: Awaited<ReturnType<typeof planned>> | undefined;
  const host = await stoppedAt("stopped.sqlite", at, async (first) => {
    const set = await planned(first);
    made = set;
    await before(first, set);
    return async () => {
      expect((await call(first, "POST", ...act(set))).status).toBe(500);
    };
  });
  if (made === undefined) {
    throw new Error("nothing was set up");
  }
  expect(await state(host, made)).toEqual(await state(whole, reference));
}

const cook = (host: Host, made: Awaited<ReturnType<typeof planned>>) => ok(host, "POST", "/recipes/cooks", made.request);
const cookAndEat = async (host: Host, made: Awaited<ReturnType<typeof planned>>) => {
  await cook(host, made);
  await ok(host, "POST", `/planner/entries/${made.leftover}/eat`, made.eat);
};

for (const at of points(["deduct", "record", "leftovers", "plan"])) {
  test(`a planned meal's cook stopped at "${at}" is finished at the next start`, () => sameAsWhole(at, () => Promise.resolve(), (made) => ["/recipes/cooks", made.request]));
}
for (const at of points(["restore", "unplan", "mark_undone"])) {
  test(`a planned meal's undo stopped at "${at}" is finished at the next start`, () => sameAsWhole(at, cook, (made) => [`/recipes/cooks/${made.request.id}/undo`]));
}
for (const at of points(["deduct", "plan"])) {
  test(`eating stopped at "${at}" is finished at the next start`, () => sameAsWhole(at, cook, (made) => [`/planner/entries/${made.leftover}/eat`, made.eat]));
}
for (const at of points(["restore", "plan"])) {
  test(`an undo of eating stopped at "${at}" is finished at the next start`, () => sameAsWhole(at, cookAndEat, (made) => [`/planner/entries/${made.leftover}/eat/undo`]));
}
