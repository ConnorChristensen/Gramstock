// The host's workflows over HTTP (cooking, eating, meals from a template, and undoing them), on the real modules and one SQLite file (ERD section 12): what a cook
// does to stock, what is refused with nothing written, and that stopping the host anywhere in a workflow and
// starting it again ends as if it had not stopped.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { CookId, FoodId, MealSlotId, newId, PackageId, PlanEntryId, RecipeId, RecipeIngredientId, RecipeStepId, RecipeTemplateId, RecipeTemplatePartId } from "@gramstock/shared/ids";
import { createSerializer } from "@gramstock/shared/serializer";
import { loadConfig } from "../src/config.ts";
import { openDatabase } from "../src/database.ts";
import { DEV_PERSON } from "../src/dev-context.ts";
import { createHost } from "../src/main.ts";
import { createWorkflows } from "../src/workflows.ts";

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
  rows: z.array(z.object({ food_id: FoodId, fill: z.object({ food_id: FoodId, amount: z.number() }).nullable() })),
  stock: z.object({
    packages: z.array(z.object({ package: z.object({ id: PackageId, updated_at: z.string() }), amount: z.number() })),
    shortfalls: z.array(z.object({ food_id: FoodId, amount: z.number() })),
  }),
});

const Packages = z.array(z.object({ product_id: FoodId, remaining: z.number(), opened_at: z.string().nullable(), frozen: z.boolean(), date: z.string().nullable(), date_origin: z.string(), cook_id: CookId.nullable(), removed_at: z.string().nullable() }));

/** The recipe's amounts as what was used. */
const usedOf = (plan: z.infer<typeof Plan>) => plan.rows.flatMap((row) => (row.fill === null ? [] : [{ for_food: row.food_id, ...row.fill }]));

/** Gives a dish, which has the leftovers shelf life, values of its own. */
async function keepDish(host: Host, dish: FoodId, values: object) {
  const { updated_at } = z.object({ updated_at: z.string().nullable() }).parse(await ok(host, "GET", `/stock/foods/${dish}/shelf-life`));
  await ok(host, "PUT", `/stock/foods/${dish}/shelf-life`, { expected_updated_at: updated_at, pick: { kind: "own", values } });
}

/** A chili of 400 g of beans and 100 g of rice, with 500 g of each in stock, and the confirmation of cooking it. */
async function kitchen(host: Host) {
  const [beans, rice] = [newId(FoodId), newId(FoodId)];
  for (const [id, name] of [[beans, "Test Beans"], [rice, "Test Rice"]] as const) {
    await ok(host, "POST", "/catalog/foods", { kind: "product", id, name, measure: "g", package_size: 500 });
    await ok(host, "POST", "/stock/packages", { ids: [newId(PackageId)], product_id: id, date: "2027-06-01" });
  }
  const [recipe, dish, step] = [newId(RecipeId), newId(FoodId), newId(RecipeStepId)];
  await ok(host, "POST", "/recipes", {
    id: recipe,
    output_food_id: dish,
    name: "Test Chili",
    type: "main",
    steps: [{ id: step, text: "Simmer." }],
    ingredients: [
      { id: newId(RecipeIngredientId), step_id: step, food_id: beans, amount: 400 },
      { id: newId(RecipeIngredientId), step_id: step, food_id: rice, amount: 100 },
    ],
  });
  await keepDish(host, dish, { date_type: "best_before", frozen: { amount: 90, unit: "day" } });
  const plan = Plan.parse(await ok(host, "POST", `/recipes/${recipe}/cook-plan`, {}));
  const request = {
    id: newId(CookId),
    recipe_id: recipe,
    made_g: 500,
    eaten_g: 200,
    save_finished_weight: true,
    used: usedOf(plan),
    leftovers: { package_id: newId(PackageId), frozen: true, date: "2027-03-01", date_is_default: true },
  };
  return { beans, rice, dish, recipe, request };
}

/** Stock and the recipe as a person sees them, without IDs and times that differ from run to run. */
async function seen(host: Host, made: Pick<Awaited<ReturnType<typeof kitchen>>, "beans" | "rice" | "dish" | "recipe">) {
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
  const refused = await call(host, "POST", "/recipes/cooks", { ...made.request, leftovers: null });
  expect([refused.status, Refused.parse(refused.json).data.code]).toEqual([422, "leftovers_mismatch"]);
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

for (const at of points(["deduct", "record", "nutrition", "leftovers", "plan"])) {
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

for (const at of points(["restore", "unplan", "nutrition", "mark_undone"])) {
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

test("F8: a cook that says what was used takes that, once however often it is sent, and undo puts it back", async () => {
  const host = await hostOn("used.sqlite");
  const made = await kitchen(host);
  const before = await seen(host, made);
  // The rice is left out, and more beans went in than the recipe says.
  const request = { ...made.request, used: [{ for_food: made.beans, food_id: made.beans, amount: 600 }] };
  await ok(host, "POST", "/recipes/cooks", request);
  const after = await seen(host, made);
  expect(after.stock.map((row) => [row.food, row.remaining])).toEqual([["beans", 0], ["chili", 300], ["rice", 500]]);
  await ok(host, "POST", "/recipes/cooks", request);
  expect(await seen(host, made)).toEqual(after);
  await ok(host, "POST", `/recipes/cooks/${request.id}/undo`);
  expect((await seen(host, made)).stock.filter((row) => !row.gone)).toEqual(before.stock);
});

test("D7a: a package past its date is refused until it is confirmed, and can be left out of the plan", async () => {
  const host = await hostOn("past.sqlite");
  const made = await kitchen(host);
  const old = newId(PackageId);
  await ok(host, "POST", "/stock/packages", { ids: [old], product_id: made.beans, date: "2020-01-01" });
  const planOf = async (without: string[]) => Plan.parse(await ok(host, "POST", `/recipes/${made.recipe}/cook-plan`, { target_g: 1000, without }));
  // 800 g of beans for a double batch: 500 in date, the rest from the old package.
  const entry = (await planOf([])).stock.packages.find((row) => row.package.id === old);
  expect(entry?.amount).toBe(300);
  const declined = await planOf([old]);
  expect(declined.stock.packages.some((row) => row.package.id === old)).toBe(false);
  expect(declined.stock.shortfalls).toEqual([{ food_id: made.beans, amount: 300 }]);

  const request = { ...made.request, target_g: 1000, made_g: 1000, used: usedOf(await planOf([])) };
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

for (const at of points(["deduct", "record", "nutrition", "leftovers", "plan"])) {
  test(`a planned meal's cook stopped at "${at}" is finished at the next start`, () => sameAsWhole(at, () => Promise.resolve(), (made) => ["/recipes/cooks", made.request]));
}
for (const at of points(["restore", "unplan", "nutrition", "mark_undone"])) {
  test(`a planned meal's undo stopped at "${at}" is finished at the next start`, () => sameAsWhole(at, cook, (made) => [`/recipes/cooks/${made.request.id}/undo`]));
}
for (const at of points(["deduct", "plan"])) {
  test(`eating stopped at "${at}" is finished at the next start`, () => sameAsWhole(at, cook, (made) => [`/planner/entries/${made.leftover}/eat`, made.eat]));
}
for (const at of points(["restore", "plan"])) {
  test(`an undo of eating stopped at "${at}" is finished at the next start`, () => sameAsWhole(at, cookAndEat, (made) => [`/planner/entries/${made.leftover}/eat/undo`]));
}

const Filled = z.object({ template: z.object({ updated_at: z.string() }), parts: z.array(z.object({ id: z.string(), picks: z.array(FoodId) })) });
const BowlWeek = z.object({ today: z.string(), meals: z.array(z.object({ id: PlanEntryId, label: z.object({ name: z.string() }), recipe_id: RecipeId, batch_g: z.number(), missing: z.array(z.object({ name: z.string() })) })) });

/** The kitchen with a template of 200 g of beans or rice and 100 g of rice, and a bowl of it for today's lunch, filled and not yet added. */
async function templated(host: Host) {
  const made = await kitchen(host);
  const template = newId(RecipeTemplateId);
  await ok(host, "POST", "/recipes/templates", {
    id: template,
    name: "Test Bowl",
    type: "main",
    parts: [
      { id: newId(RecipeTemplatePartId), name: "Main", min_count: 1, max_count: 1, rows: [{ food_id: made.beans, amount_each: 200 }, { food_id: made.rice, amount_each: 200 }] },
      { id: newId(RecipeTemplatePartId), name: "Rice", min_count: 1, max_count: 1, rows: [{ food_id: made.rice, amount_each: 100 }] },
    ],
  });
  const { slots } = z.object({ slots: z.array(z.object({ id: z.string() })) }).parse(await ok(host, "GET", "/planner/slots"));
  const { today } = BowlWeek.pick({ today: true }).parse(await ok(host, "GET", "/planner/week"));
  const place = { date: today, slot_id: slots[1]?.id, people: [DEV_PERSON], template_id: template };
  const bowl = async () => {
    const filled = Filled.parse(await ok(host, "POST", "/planner/bowls/suggestion", place));
    return { ...place, id: newId(PlanEntryId), recipe_id: newId(RecipeId), output_food_id: newId(FoodId), template_updated_at: filled.template.updated_at, parts: filled.parts.map((part) => ({ part_id: part.id, food_ids: part.picks })) };
  };
  return { ...made, template, slots, bowl, request: await bowl() };
}

/** The plan, the bowl's recipe and dish, and what the household can choose from, as a person sees them. */
async function bowlState(host: Host, request: Awaited<ReturnType<typeof templated>>["request"]) {
  const week = BowlWeek.parse(await ok(host, "GET", "/planner/week"));
  const recipe = await call(host, "GET", `/recipes/${request.recipe_id}`);
  const dish = await call(host, "GET", `/catalog/foods/${request.output_food_id}`);
  const Archived = z.object({ archived_at: z.string().nullable() }).loose();
  const listed = z.array(z.object({ food: z.object({ name: z.string() }) })).parse(await ok(host, "GET", "/catalog/foods"));
  const shelf = await call(host, "GET", `/stock/foods/${request.output_food_id}/shelf-life`);
  return {
    meals: week.meals.map((meal) => [meal.id === request.id, meal.label.name, meal.batch_g, meal.missing]),
    recipe: recipe.status === 200 ? z.object({ recipe: Archived }).parse(recipe.json).recipe.archived_at !== null ? "deleted" : "there" : "none",
    dish: dish.status === 200 ? z.object({ food: Archived }).parse(dish.json).food.archived_at !== null ? "deleted" : "there" : "none",
    foods: listed.map((view) => view.food.name),
    dates: shelf.status === 200 ? z.object({ pick: z.string(), date_type: z.string(), shelf_life: z.object({ name: z.string().nullable() }).loose().nullable() }).loose().transform((view) => [view.shelf_life?.name ?? view.pick, view.date_type]).parse(shelf.json) : null,
  };
}

test("F14: a meal from a template is planned with a recipe of its own, cooked, undone and removed with it", async () => {
  const host = await hostOn("bowl.sqlite");
  const { request, dish, bowl } = await templated(host);
  await ok(host, "POST", "/planner/bowls", request);
  await ok(host, "POST", "/planner/bowls", request);
  const planned = await bowlState(host, request);
  expect(planned).toMatchObject({ meals: [[true, "Test Bowl", 300, []]], recipe: "there", dish: "there", dates: ["Leftovers", "use_by"] });
  // Its dish is in no picker, nor is its recipe in the list.
  expect(planned.foods.toSorted()).toEqual(["Fruit", "Test Beans", "Test Chili", "Test Rice", "Vegetable"]);
  expect(JSON.stringify(await ok(host, "GET", "/recipes"))).not.toContain("Test Bowl");
  expect(dish).not.toBe(request.output_food_id);
  const other = await call(host, "POST", "/planner/bowls", { ...request, recipe_id: newId(RecipeId) });
  expect(Refused.parse(other.json).data.code).toBe("id_in_use");

  // Its recipe can't be deleted by itself, and it cooks and is undone like any planned meal.
  expect(Refused.parse((await call(host, "POST", `/recipes/${request.recipe_id}/archive`)).json).data.code).toBe("recipe_of_meal");
  const plan = Plan.parse(await ok(host, "POST", `/recipes/${request.recipe_id}/cook-plan`, { target_g: 300 }));
  const cook = { id: newId(CookId), recipe_id: request.recipe_id, made_g: 300, eaten_g: 300, target_g: 300, used: usedOf(plan), leftovers: null, meal: { entry_id: request.id, eaten: [{ person_id: DEV_PERSON, grams: 300 }] } };
  await ok(host, "POST", "/recipes/cooks", cook);
  const left = Packages.parse(await ok(host, "GET", "/stock/packages")).reduce((sum, row) => sum + row.remaining, 0);
  expect(left).toBe(700);
  const Template = z.object({ last_cooked_at: z.string().nullable() });
  expect(Template.parse(await ok(host, "GET", `/recipes/templates/${request.template_id}`)).last_cooked_at).not.toBeNull();
  expect(Refused.parse((await call(host, "DELETE", `/planner/entries/${request.id}`)).json).data.code).toBe("entry_done");
  await ok(host, "POST", `/recipes/cooks/${cook.id}/undo`);
  expect(Template.parse(await ok(host, "GET", `/recipes/templates/${request.template_id}`)).last_cooked_at).toBeNull();

  // What was set on this dish is its own: the next bowl's starts with the leftovers shelf life again.
  await keepDish(host, request.output_food_id, { date_type: "best_before", sealed: { amount: 3, unit: "day" } });
  const next = await bowl();
  await ok(host, "POST", "/planner/bowls", next);
  expect((await bowlState(host, next)).dates).toEqual(["Leftovers", "use_by"]);

  await ok(host, "DELETE", `/planner/entries/${request.id}`);
  await ok(host, "DELETE", `/planner/entries/${request.id}`);
  expect(await bowlState(host, request)).toMatchObject({ meals: [[false, "Test Bowl", 300, []]], recipe: "deleted", dish: "deleted" });
});

test("F14: a refused bowl writes nothing, and says what recipes refused", async () => {
  const host = await hostOn("refused.sqlite");
  const { request } = await templated(host);
  const before = await bowlState(host, request);
  const refused = async (changes: object) => Refused.parse((await call(host, "POST", "/planner/bowls", { ...request, ...changes })).json).data;
  expect((await refused({ date: "2020-01-01" })).code).toBe("day_past");
  expect((await refused({ parts: [] })).refusal?.code).toBe("invalid_input");
  await ok(host, "POST", `/recipes/templates/${request.template_id}/archive`);
  expect((await refused({})).refusal?.code).toBe("template_archived");
  expect(await bowlState(host, request)).toEqual(before);
});

for (const at of points(["make", "plan"])) {
  test(`planning a bowl stopped at "${at}" is finished at the next start`, async () => {
    const whole = await hostOn("whole.sqlite");
    const reference = await templated(whole);
    await ok(whole, "POST", "/planner/bowls", reference.request);
    let made: Awaited<ReturnType<typeof templated>> | undefined;
    const host = await stoppedAt("stopped.sqlite", at, async (first) => {
      const set = await templated(first);
      made = set;
      return async () => {
        expect((await call(first, "POST", "/planner/bowls", set.request)).status).toBe(500);
      };
    });
    const { request } = made ?? expect.unreachable("nothing was set up");
    expect(await bowlState(host, request)).toEqual(await bowlState(whole, reference.request));
  });
}

for (const at of points(["unplan", "unmake"])) {
  test(`removing a bowl stopped at "${at}" is finished at the next start`, async () => {
    let made: Awaited<ReturnType<typeof templated>> | undefined;
    const host = await stoppedAt("stopped.sqlite", at, async (first) => {
      const set = await templated(first);
      made = set;
      await ok(first, "POST", "/planner/bowls", set.request);
      return async () => {
        expect((await call(first, "DELETE", `/planner/entries/${set.request.id}`)).status).toBe(500);
      };
    });
    const { request } = made ?? expect.unreachable("nothing was set up");
    expect(await bowlState(host, request)).toMatchObject({ meals: [], recipe: "deleted", dish: "deleted" });
  });
}

test("F14: a bowl the plan refuses at the last has its recipe deleted again, and isn't tried again", async () => {
  let stopping = false;
  const first = await hostOn("late.sqlite", (reached) => {
    if (stopping && reached === "make: noted") {
      throw new Error("the host stops here");
    }
  });
  const { request, slots } = await templated(first);
  stopping = true;
  const silenced = console.error;
  console.error = () => undefined;
  try {
    expect((await call(first, "POST", "/planner/bowls", request)).status).toBe(500);
    // The meal isn't there yet, so the slot it was meant for can go.
    const { updated_at } = z.object({ updated_at: z.string() }).parse(await ok(first, "GET", "/planner/slots"));
    await ok(first, "PUT", "/planner/slots", { slots: slots.filter((slot) => slot.id !== request.slot_id).map(({ id }, index) => ({ id, name: `Test ${String(index)}` })), expected_updated_at: updated_at });
    first.db.$client.close();
    const second = await hostOn("late.sqlite");
    await second.workflows.resume("all");
    expect(await bowlState(second, request)).toMatchObject({ meals: [], recipe: "deleted", dish: "deleted" });
    await ok(second, "DELETE", `/planner/entries/${request.id}`);
  } finally {
    console.error = silenced;
  }
});

/** Turns nutrition on and makes a recipe of 100 g of a category, of whose two bars only one is in stock, 100 g of it. */
async function bars(host: Host) {
  const [category, held, other] = [newId(FoodId), newId(FoodId), newId(FoodId)];
  await ok(host, "PUT", "/nutrition/settings", { tracking: true, expected_updated_at: null });
  await ok(host, "POST", "/catalog/foods", { kind: "category", id: category, name: "Test Bars", measure: "g" });
  for (const [id, name, energy] of [[held, "Test Bar A", 100], [other, "Test Bar B", 300]] as const) {
    await ok(host, "POST", "/catalog/foods", { kind: "product", id, name, measure: "g", package_size: 100 });
    await ok(host, "PUT", `/catalog/categories/${category}/members/${id}`);
    await ok(host, "PUT", `/nutrition/foods/${id}/values`, { values: [{ code: "energy_kcal", per_100: energy, source: "label" }], expected_updated_at: null });
  }
  await ok(host, "POST", "/stock/packages", { ids: [newId(PackageId)], product_id: held, date: "2027-06-01" });
  const [recipe, step] = [newId(RecipeId), newId(RecipeStepId)];
  await ok(host, "POST", "/recipes", {
    id: recipe,
    output_food_id: newId(FoodId),
    name: "Test Snack",
    type: "snack",
    steps: [{ id: step, text: "Unwrap." }],
    ingredients: [{ id: newId(RecipeIngredientId), step_id: step, food_id: category, amount: 100 }],
  });
  const plan = Plan.parse(await ok(host, "POST", `/recipes/${recipe}/cook-plan`, {}));
  const request = {
    id: newId(CookId),
    recipe_id: recipe,
    made_g: 100,
    eaten_g: 100,
    save_finished_weight: false,
    used: usedOf(plan),
    leftovers: null,
  };
  return { held, recipe, request };
}

/** The energy of 100 g of a meal from the batch. */
async function energyOf(host: Host, made: Awaited<ReturnType<typeof bars>>) {
  const totals = await host.nutrition.totals(await host.jobContext(), {
    days: [{ person_id: DEV_PERSON, date: "2027-01-01", meals: [{ entry_id: newId(PlanEntryId), served: { kind: "cook", cook_id: made.request.id, recipe_id: made.recipe }, grams: 100 }] }],
  });
  const value = totals.days[0]?.values.energy_kcal;
  return value?.status === "known" ? value.range : value;
}

const exactly = (amount: number) => ({ min: amount, avg: amount, max: amount });

/** A new value for the bar that was in stock: what was kept of a batch doesn't move, the recipe does. */
async function changeHeld(host: Host, held: FoodId) {
  const { updated_at } = z.object({ updated_at: z.string() }).parse(await ok(host, "GET", `/nutrition/foods/${held}/values`));
  await ok(host, "PUT", `/nutrition/foods/${held}/values`, { values: [{ code: "energy_kcal", per_100: 150, source: "label" }], expected_updated_at: updated_at });
}

for (const at of points(["deduct", "record", "nutrition", "leftovers", "plan"])) {
  test(`E4: a cook stopped at "${at}" keeps the values from before stock changed`, async () => {
    let made: Awaited<ReturnType<typeof bars>> | undefined;
    const host = await stoppedAt("values.sqlite", at, async (first) => {
      made = await bars(first);
      const { request } = made;
      return async () => {
        expect((await call(first, "POST", "/recipes/cooks", request)).status).toBe(500);
      };
    });
    const set = made ?? expect.unreachable("nothing was set up");
    // The cook used up the only bar in stock: live, the category is now both bars.
    await changeHeld(host, set.held);
    expect(await energyOf(host, set)).toEqual(exactly(100));
  });
}

test("F8a: undoing a cook deletes what was kept of it", async () => {
  const host = await hostOn("forgotten.sqlite");
  const made = await bars(host);
  await ok(host, "POST", "/recipes/cooks", made.request);
  await ok(host, "POST", `/recipes/cooks/${made.request.id}/undo`);
  await changeHeld(host, made.held);
  expect(await energyOf(host, made)).toEqual(exactly(150));
});

test("a cook begun without the nutrition module is finished with it, and keeps no values", async () => {
  const host = await hostOn("without.sqlite");
  const made = await bars(host);
  const without = createWorkflows({
    db: host.db,
    serialize: createSerializer(),
    recipes: host.recipes,
    stock: host.stock,
    planner: host.planner,
    checkpoint: (at) => {
      if (at === "record: noted") {
        throw new Error("the host stops here");
      }
    },
  });
  await expect(without.cook(await host.jobContext(), made.request)).rejects.toThrow("the host stops here");
  await host.workflows.resume("all");
  await changeHeld(host, made.held);
  // Live: the bar is used up, so both bars count.
  expect(await energyOf(host, made)).toEqual({ min: 150, avg: 225, max: 300 });
});

test("F10a: a meal from a template taken off a day gone by has its recipe deleted too", async () => {
  const host = await hostOn("bowl.sqlite");
  const { request } = await templated(host);
  await ok(host, "POST", "/planner/bowls", request);
  host.db.$client.close();
  const config = configFor("bowl.sqlite");
  const later = await createHost(config, openDatabase(config.databasePath), { lookupBarcode: () => Promise.resolve({ status: "not_found" }) }, undefined, () => Date.now() + 86_400_000);
  await ok(later, "DELETE", `/planner/past-entries/${request.id}`);
  await ok(later, "DELETE", `/planner/past-entries/${request.id}`);
  expect(await bowlState(later, request)).toMatchObject({ recipe: "deleted", dish: "deleted" });
  later.db.$client.close();
});

/** The kitchen, and a cook of its chili that puts it on today's plan, 200 g eaten of 500 g (F15). */
async function logged(host: Host) {
  const made = await kitchen(host);
  const { slots } = z.object({ slots: z.array(z.object({ id: z.string() })) }).parse(await ok(host, "GET", "/planner/slots"));
  const { today } = Week.parse(await ok(host, "GET", "/planner/week"));
  const entry = newId(PlanEntryId);
  const meal = { entry_id: entry, eaten: [{ person_id: DEV_PERSON, grams: 200 }], add: { date: today, slot_id: slots[2]?.id } };
  const request = { ...made.request, used: [{ for_food: made.beans, food_id: made.beans, amount: 300 }], meal };
  return { ...made, request, today, entry, slots };
}

async function onPlan(host: Host, made: Awaited<ReturnType<typeof logged>>) {
  const { meals } = Week.parse(await ok(host, "GET", `/planner/week?date=${made.today}`));
  return { ...(await seen(host, made)), meals: meals.map((meal) => [meal.done, meal.portions.map((portion) => portion.grams)]) };
}

test("F15: a logged meal is cooked and put on today's plan, once however often it is sent, and undo takes it off", async () => {
  const host = await hostOn("log.sqlite");
  const made = await logged(host);
  const before = await onPlan(host, made);
  await ok(host, "POST", "/recipes/cooks", made.request);
  const after = await onPlan(host, made);
  expect(after.meals).toEqual([[true, [200]]]);
  expect(after.stock.map((row) => [row.food, row.remaining])).toEqual([["beans", 200], ["chili", 300], ["rice", 500]]);
  await ok(host, "POST", "/recipes/cooks", made.request);
  expect(await onPlan(host, made)).toEqual(after);
  await ok(host, "POST", `/recipes/cooks/${made.request.id}/undo`);
  const undone = await onPlan(host, made);
  expect(undone.meals).toEqual([]);
  expect(undone.stock.filter((row) => !row.gone)).toEqual(before.stock);
});

test("F15: a meal that can't be added is refused before stock changes", async () => {
  const host = await hostOn("log-refused.sqlite");
  const made = await logged(host);
  const before = await onPlan(host, made);
  const send = (meal: object) => call(host, "POST", "/recipes/cooks", { ...made.request, meal: { ...made.request.meal, ...meal } });
  expect(Refused.parse((await send({ add: { date: "2020-01-01", slot_id: made.slots[2]?.id } })).json).data).toMatchObject({ code: "meal_refused", reason: "day_too_old" });
  expect(Refused.parse((await send({ add: { date: made.today, slot_id: newId(MealSlotId) } })).json).data).toMatchObject({ code: "meal_refused", reason: "slot_not_found" });
  // More eaten than was made.
  expect(Refused.parse((await call(host, "POST", "/recipes/cooks", { ...made.request, eaten_g: 600, meal: { ...made.request.meal, eaten: [{ person_id: DEV_PERSON, grams: 600 }] } })).json).data.code).toBe("eaten_more_than_made");
  expect(await onPlan(host, made)).toEqual(before);
});

for (const at of points(["deduct", "record", "nutrition", "leftovers", "plan"])) {
  test(`a logged meal's cook stopped at "${at}" is finished at the next start`, async () => {
    const whole = await hostOn("log-whole.sqlite");
    const reference = await logged(whole);
    await ok(whole, "POST", "/recipes/cooks", reference.request);

    let made: Awaited<ReturnType<typeof logged>> | undefined;
    const host = await stoppedAt("log-stopped.sqlite", at, async (first) => {
      const set = await logged(first);
      made = set;
      return async () => {
        expect((await call(first, "POST", "/recipes/cooks", set.request)).status).toBe(500);
      };
    });
    if (made === undefined) {
      throw new Error("nothing was set up");
    }
    expect(await onPlan(host, made)).toEqual(await onPlan(whole, reference));
  });
}

/** A meal logged by name: 300 g of beans, 200 g of it eaten today and the rest kept (F15). */
async function named(host: Host) {
  const made = await kitchen(host);
  const { slots } = z.object({ slots: z.array(z.object({ id: z.string() })) }).parse(await ok(host, "GET", "/planner/slots"));
  const { today } = Week.parse(await ok(host, "GET", "/planner/week"));
  const [recipe, dish, entry] = [newId(RecipeId), newId(FoodId), newId(PlanEntryId)];
  const request = {
    id: newId(CookId),
    recipe_id: recipe,
    output_food_id: dish,
    name: "Test Toast",
    made_g: 300,
    eaten_g: 200,
    used: [{ food_id: made.beans, amount: 300 }],
    meal: { entry_id: entry, eaten: [{ person_id: DEV_PERSON, grams: 200 }], add: { date: today, slot_id: slots[2]?.id } },
    leftovers: { package_id: newId(PackageId), frozen: false, date: "2027-01-05", date_is_default: false },
  };
  // What is seen of stock names the new dish as the chili's would be.
  return { ...made, dish, meal: recipe, entry, today, slots, named: request };
}

async function namedState(host: Host, made: Awaited<ReturnType<typeof named>>) {
  const { meals } = Week.parse(await ok(host, "GET", `/planner/week?date=${made.today}`));
  const found = await call(host, "GET", `/recipes/${made.meal}`);
  const recipe = found.status === 200 ? z.object({ recipe: z.object({ of_meal: z.boolean(), archived_at: z.string().nullable() }) }).parse(found.json).recipe : null;
  return {
    stock: (await seen(host, made)).stock,
    meals: meals.map((meal) => [meal.done, meal.portions.map((portion) => portion.grams)]),
    recipe: recipe === null ? null : { of_meal: recipe.of_meal, deleted: recipe.archived_at !== null },
  };
}

test("F15: a meal logged by name gets a recipe nobody is offered, once however often it is sent, and undo deletes it", async () => {
  const host = await hostOn("named.sqlite");
  const made = await named(host);
  const before = await namedState(host, made);
  await ok(host, "POST", "/recipes/meals", made.named);
  const after = await namedState(host, made);
  expect(after.recipe).toEqual({ of_meal: true, deleted: false });
  expect(after.meals).toEqual([[true, [200]]]);
  expect(after.stock.map((row) => [row.food, row.remaining])).toEqual([["beans", 200], ["chili", 100], ["rice", 500]]);
  await ok(host, "POST", "/recipes/meals", made.named);
  expect(await namedState(host, made)).toEqual(after);

  for (const path of ["/recipes", "/recipes/cookable", "/catalog/foods"]) {
    expect(JSON.stringify(await ok(host, "GET", path))).not.toContain("Test Toast");
  }
  expect(Refused.parse((await call(host, "POST", `/recipes/${made.meal}/archive`)).json).data.code).toBe("recipe_of_meal");

  await ok(host, "POST", `/recipes/cooks/${made.named.id}/undo`);
  const undone = await namedState(host, made);
  expect([undone.meals, undone.recipe]).toEqual([[], { of_meal: true, deleted: true }]);
  expect(undone.stock.filter((row) => !row.gone)).toEqual(before.stock);
});

test("F15: a named meal that is refused leaves no recipe behind that anything shows", async () => {
  const host = await hostOn("named-refused.sqlite");
  const made = await named(host);
  const before = await namedState(host, made);
  const refused = await call(host, "POST", "/recipes/meals", { ...made.named, meal: { ...made.named.meal, add: { date: "2020-01-01", slot_id: made.slots[2]?.id } } });
  expect(Refused.parse(refused.json).data).toMatchObject({ code: "meal_refused", reason: "day_too_old" });
  const after = await namedState(host, made);
  expect([after.stock, after.meals, after.recipe]).toEqual([before.stock, [], { of_meal: true, deleted: true }]);
  // The caller sends it again with IDs of its own for the recipe and its dish.
  await ok(host, "POST", "/recipes/meals", { ...made.named, recipe_id: newId(RecipeId), output_food_id: newId(FoodId) });
  expect((await namedState(host, made)).meals).toEqual([[true, [200]]]);
});

test("F15: a named meal is valued from what went in, and a food without values leaves it only bounded", async () => {
  const host = await hostOn("named-values.sqlite");
  const valued = await named(host);
  await ok(host, "PUT", "/nutrition/settings", { tracking: true, expected_updated_at: null });
  await ok(host, "PUT", `/nutrition/foods/${valued.beans}/values`, { values: [{ code: "energy_kcal", per_100: 100, source: "label" }], expected_updated_at: null });
  await ok(host, "POST", "/recipes/meals", valued.named);
  const energyAt = async (cook_id: CookId, recipe_id: RecipeId) => {
    const totals = await host.nutrition.totals(await host.jobContext(), {
      days: [{ person_id: DEV_PERSON, date: "2027-01-01", meals: [{ entry_id: newId(PlanEntryId), served: { kind: "cook", cook_id, recipe_id }, grams: 100 }] }],
    });
    return totals.days[0]?.values.energy_kcal;
  };
  const known = await energyAt(valued.named.id, valued.meal);
  expect(known?.status === "known" ? known.range : known).toEqual({ min: 100, avg: 100, max: 100 });

  const [recipe, dish] = [newId(RecipeId), newId(FoodId)];
  const mixed = { ...valued.named, id: newId(CookId), recipe_id: recipe, output_food_id: dish, made_g: 200, eaten_g: 200, used: [{ food_id: valued.rice, amount: 200 }], meal: { ...valued.named.meal, entry_id: newId(PlanEntryId) }, leftovers: null };
  await ok(host, "POST", "/recipes/meals", mixed);
  expect(await energyAt(mixed.id, recipe)).toMatchObject({ status: "at_least", range: { min: 0, max: 0 } });
});

for (const at of points(["make", "deduct", "record", "nutrition", "leftovers", "plan", "cook"])) {
  test(`a named meal stopped at "${at}" is finished at the next start`, async () => {
    const whole = await hostOn("named-whole.sqlite");
    const reference = await named(whole);
    await ok(whole, "POST", "/recipes/meals", reference.named);

    let made: Awaited<ReturnType<typeof named>> | undefined;
    const host = await stoppedAt("named-stopped.sqlite", at, async (first) => {
      const set = await named(first);
      made = set;
      return async () => {
        expect((await call(first, "POST", "/recipes/meals", set.named)).status).toBe(500);
      };
    });
    if (made === undefined) {
      throw new Error("nothing was set up");
    }
    expect(await namedState(host, made)).toEqual(await namedState(whole, reference));
  });
}

/** A template of rice or beans, and a meal logged from it with beans, which the template also allows (F15). */
async function fromTemplate(host: Host) {
  const made = await named(host);
  const template = newId(RecipeTemplateId);
  await ok(host, "POST", "/recipes/templates", {
    id: template,
    name: "Test Bowl",
    type: "main",
    parts: [{ id: newId(RecipeTemplatePartId), name: "Base", min_count: 1, max_count: 1, rows: [{ food_id: made.beans, amount_each: 100 }, { food_id: made.rice, amount_each: 80 }] }],
  });
  return { ...made, template, named: { ...made.named, name: "Test Bowl", template_id: template } };
}

test("F15: a meal logged from a template is a bowl of its own, the template stays, and undo deletes the bowl", async () => {
  const host = await hostOn("template-log.sqlite");
  const made = await fromTemplate(host);
  const before = await namedState(host, made);
  const template = await ok(host, "GET", `/recipes/templates/${made.template}`);
  await ok(host, "POST", "/recipes/meals", made.named);
  await ok(host, "POST", "/recipes/meals", made.named);
  const after = await namedState(host, made);
  expect([after.meals, after.recipe]).toEqual([[[true, [200]]], { of_meal: false, deleted: false }]);
  expect(after.stock.map((row) => [row.food, row.remaining])).toEqual([["beans", 200], ["chili", 100], ["rice", 500]]);
  const unchanged = z.object({ template: z.unknown(), parts: z.unknown() });
  expect(unchanged.parse(await ok(host, "GET", `/recipes/templates/${made.template}`))).toEqual(unchanged.parse(template));
  expect(JSON.stringify(await ok(host, "GET", "/recipes"))).not.toContain("Test Bowl");

  await ok(host, "POST", `/recipes/cooks/${made.named.id}/undo`);
  const undone = await namedState(host, made);
  expect([undone.meals, undone.recipe]).toEqual([[], { of_meal: false, deleted: true }]);
  expect(undone.stock.filter((row) => !row.gone)).toEqual(before.stock);
});

test("F15: a template logged with nobody eating keeps the leftovers and puts nothing on the plan, and undo takes the bowl too", async () => {
  const host = await hostOn("template-kept.sqlite");
  const made = await fromTemplate(host);
  const request = { ...made.named, eaten_g: 0, meal: null };
  await ok(host, "POST", "/recipes/meals", request);
  const after = await namedState(host, made);
  expect([after.meals, after.recipe]).toEqual([[], { of_meal: false, deleted: false }]);
  await ok(host, "POST", `/recipes/cooks/${request.id}/undo`);
  expect((await namedState(host, made)).recipe).toEqual({ of_meal: false, deleted: true });
  // A meal that only has a name must have been eaten.
  expect((await call(host, "POST", "/recipes/meals", { ...request, id: newId(CookId), template_id: null })).status).toBe(400);
});
