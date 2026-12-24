// What cooking does to stock: the dry run (D7, D11), taking the amounts (D5, D7), leftovers (D12) and undoing
// a cook (F8a). The names and amounts are made up, except where the PRD gives an example.
import { expect, test } from "bun:test";
import type { ApplyDeductionsInput, DeductionPlan, PlanDeductionsInput } from "@gramstock/stock-contract/inputs";
import type { PackageRecord } from "@gramstock/stock-contract/records";
import { CookId, MovementId, newId, PackageId } from "@gramstock/shared/ids";
import type { FoodId } from "@gramstock/shared/ids";
import { amountOf, day, makeCategory, makeProduct, newFixture, refusal, setShelfLife } from "./support.ts";
import type { Fixture } from "./support.ts";

async function add(fixture: Fixture, product: FoodId, options: { date?: string; frozen?: boolean; amount?: number } = {}): Promise<PackageId> {
  const id = newId(PackageId);
  await fixture.stock.addPackages(fixture.home, { ids: [id], product_id: product, date: day(options.date ?? "2026-09-01"), frozen: options.frozen ?? null, amount: options.amount ?? null });
  return id;
}

function plan(fixture: Fixture, ...lines: PlanDeductionsInput["lines"]): Promise<DeductionPlan> {
  return fixture.stock.planDeductions(fixture.home, { lines });
}

/** What a plan takes, as `[package, amount in g or ml]`, and what it is short of, per food. */
function taken(planned: DeductionPlan): { food: FoodId; from: [PackageId, number][]; short: number }[] {
  return planned.foods.map((food) =>
    food.status === "not_stocked"
      ? { food: food.food_id, from: [], short: 0 }
      : { food: food.food_id, from: food.deductions.map((entry) => [entry.package.id, entry.amount / 1000]), short: food.short / 1000 },
  );
}

/** What the screen sends when the person changes nothing. */
function asPlanned(planned: DeductionPlan, cook = newId(CookId)): ApplyDeductionsInput {
  const deductions = new Map<PackageId, { package_id: PackageId; amount: number; expected_updated_at: PackageRecord["updated_at"] }>();
  const shortfalls: { food_id: FoodId; amount: number }[] = [];
  for (const food of planned.foods) {
    if (food.status === "stocked") {
      for (const entry of food.deductions) {
        const before = deductions.get(entry.package.id)?.amount ?? 0;
        deductions.set(entry.package.id, { package_id: entry.package.id, amount: before + entry.amount / 1000, expected_updated_at: entry.package.updated_at });
      }
      if (food.short > 0) {
        shortfalls.push({ food_id: food.food_id, amount: food.short / 1000 });
      }
    }
  }
  return { cook_id: cook, deductions: [...deductions.values()], shortfalls };
}

async function packages(fixture: Fixture): Promise<PackageRecord[]> {
  return (await fixture.stock.listPackages(fixture.home, { include_removed: true })).toSorted((a, b) => (a.id < b.id ? -1 : 1));
}

async function packageOf(fixture: Fixture, id: PackageId): Promise<PackageRecord> {
  const found = (await packages(fixture)).find((row) => row.id === id);
  return found ?? expect.unreachable("no such package");
}

/** Everything about the packages but when they were last written. */
async function asLeft(fixture: Fixture): Promise<PackageRecord[]> {
  return (await packages(fixture)).map((row) => ({ ...row, updated_at: row.created_at }));
}

test("D7: opened packages first, then the soonest date, moving on when one runs out; frozen ones last", async () => {
  const fixture = newFixture();
  const tomatoes = await makeProduct(fixture, "Test Tomatoes", { size: 400 });
  const frozen = await add(fixture, tomatoes, { date: "2026-04-01", frozen: true });
  const late = await add(fixture, tomatoes, { date: "2026-10-01" });
  const soon = await add(fixture, tomatoes, { date: "2026-05-01" });
  const opened = await add(fixture, tomatoes, { date: "2026-12-01" });
  await fixture.stock.openPackage(fixture.home, { movement_id: newId(MovementId), package_id: opened });

  expect(taken(await plan(fixture, { food_id: tomatoes, amount: 1000 }))).toEqual([{ food: tomatoes, from: [[opened, 400], [soon, 400], [late, 200]], short: 0 }]);
  expect(taken(await plan(fixture, { food_id: tomatoes, amount: 1500 }))).toEqual([{ food: tomatoes, from: [[opened, 400], [soon, 400], [late, 400], [frozen, 300]], short: 0 }]);
});

test("a dry run changes nothing", async () => {
  const fixture = newFixture();
  const rice = await makeProduct(fixture, "Test Rice");
  await add(fixture, rice);
  const before = await packages(fixture);
  const events = await fixture.stock.listEvents(fixture.home, {});

  await plan(fixture, { food_id: rice, amount: 900 });

  expect(await packages(fixture)).toEqual(before);
  expect(await fixture.stock.listEvents(fixture.home, {})).toEqual(events);
  expect(await fixture.stock.listShortfalls(fixture.home)).toEqual([]);
});

test("D7, D11: a category draws from every product inside it, and what isn't there is short", async () => {
  const fixture = newFixture();
  const chocolate = makeCategory(fixture, "Test Chocolate");
  const dark = await makeProduct(fixture, "Test Dark Bar", { size: 100, parents: [chocolate] });
  const milk = await makeProduct(fixture, "Test Milk Bar", { size: 100, parents: [chocolate] });
  const later = await add(fixture, dark, { date: "2026-08-01" });
  const sooner = await add(fixture, milk, { date: "2026-06-01" });

  expect(taken(await plan(fixture, { food_id: chocolate, amount: 250 }))).toEqual([{ food: chocolate, from: [[sooner, 100], [later, 100]], short: 50 }]);
});

test("one food named twice is added up; a package used for one food isn't there for another", async () => {
  const fixture = newFixture();
  const chocolate = makeCategory(fixture, "Test Chocolate");
  const dark = await makeProduct(fixture, "Test Dark Bar", { size: 100, parents: [chocolate] });
  const bar = await add(fixture, dark);

  expect(taken(await plan(fixture, { food_id: chocolate, amount: 40 }, { food_id: dark, amount: 50 }, { food_id: chocolate, amount: 30 }))).toEqual([
    { food: chocolate, from: [[bar, 50]], short: 20 },
    { food: dark, from: [[bar, 50]], short: 0 },
  ]);
});

test("E8: overlapping categories are both covered when stock allows, even against the draw order", async () => {
  const fixture = newFixture();
  const cheese = makeCategory(fixture, "Test Cheese");
  const italian = makeCategory(fixture, "Test Italian");
  const both = await makeProduct(fixture, "Test Parmesan", { size: 100, parents: [cheese, italian] });
  const plain = await makeProduct(fixture, "Test Cheddar", { size: 100, parents: [cheese] });
  const other = await makeProduct(fixture, "Test Pesto", { size: 30, parents: [italian] });
  // Cheese would take the parmesan first by date, which Italian needs.
  const parmesan = await add(fixture, both, { date: "2026-04-01" });
  const cheddar = await add(fixture, plain, { date: "2026-09-01" });
  const pesto = await add(fixture, other, { date: "2026-09-01" });

  expect(taken(await plan(fixture, { food_id: cheese, amount: 100 }, { food_id: italian, amount: 130 }))).toEqual([
    { food: cheese, from: [[cheddar, 100]], short: 0 },
    { food: italian, from: [[parmesan, 100], [pesto, 30]], short: 0 },
  ]);
});

test("D10, B9a: probably-empty packages are skipped, and a food never stocked is never deducted", async () => {
  const fixture = newFixture();
  const flour = await makeProduct(fixture, "Test Flour");
  const water = await makeProduct(fixture, "Test Water");
  await fixture.stock.setNotStocked(fixture.home, { food_id: water, not_stocked: true });
  const emptied = await add(fixture, flour);
  await fixture.stock.applyDeductions(fixture.home, asPlanned(await plan(fixture, { food_id: flour, amount: 500 })));
  const fresh = await add(fixture, flour);
  expect((await packageOf(fixture, emptied)).remaining / 1000).toBe(0);

  const planned = await plan(fixture, { food_id: flour, amount: 100 }, { food_id: water, amount: 250 });

  expect(planned.foods[1]).toEqual({ status: "not_stocked", food_id: water });
  expect(taken(planned)[0]?.from).toEqual([[fresh, 100]]);
});

test("D8's example: 700 ml of two 1 L milks leaves 1.3 L, and a scan-out takes the 300 ml one", async () => {
  const fixture = newFixture();
  const milk = await makeProduct(fixture, "Test Milk", { measure: "ml", size: 1000 });
  await add(fixture, milk);
  await add(fixture, milk);

  await fixture.stock.applyDeductions(fixture.home, asPlanned(await plan(fixture, { food_id: milk, amount: 700 })));
  expect(amountOf(await fixture.stock.available(fixture.home, { food_id: milk })) / 1000).toBe(1300);
  await fixture.stock.scanOut(fixture.home, { movement_id: newId(MovementId), product_id: milk });
  expect(amountOf(await fixture.stock.available(fixture.home, { food_id: milk })) / 1000).toBe(1000);
});

test("D5, D7: a sealed package left with some in it is opened; one emptied or already open keeps its date", async () => {
  const fixture = newFixture();
  const cream = await makeProduct(fixture, "Test Cream", { size: 200 });
  await setShelfLife(fixture, cream, { opened_days: 3 });
  const first = await add(fixture, cream, { date: "2026-05-01" });
  const second = await add(fixture, cream, { date: "2026-06-01" });

  await fixture.stock.applyDeductions(fixture.home, asPlanned(await plan(fixture, { food_id: cream, amount: 250 })));

  expect(await packageOf(fixture, first)).toMatchObject({ remaining: 0, opened_at: null, date: day("2026-05-01"), date_origin: "printed" });
  expect(await packageOf(fixture, second)).toMatchObject({ remaining: 150_000, date: day("2026-03-04"), date_origin: "default" });
  expect((await packageOf(fixture, second)).opened_at).not.toBeNull();
});

test("F8: the amounts are taken as the person left them, and 0 takes nothing", async () => {
  const fixture = newFixture();
  const beans = await makeProduct(fixture, "Test Beans", { size: 400 });
  const first = await add(fixture, beans, { date: "2026-05-01" });
  const second = await add(fixture, beans, { date: "2026-06-01" });
  const input = asPlanned(await plan(fixture, { food_id: beans, amount: 500 }));
  const before = await packageOf(fixture, second);

  await fixture.stock.applyDeductions(fixture.home, { ...input, deductions: input.deductions.map((row) => ({ ...row, amount: row.package_id === first ? 320 : 0 })) });

  expect<number>((await packageOf(fixture, first)).remaining).toBe(80_000);
  expect(await packageOf(fixture, second)).toEqual(before);
});

test("applying is all or nothing: more than a package holds, a package changed since the plan, or one removed", async () => {
  const fixture = newFixture();
  const beans = await makeProduct(fixture, "Test Beans", { size: 400 });
  await add(fixture, beans, { date: "2026-05-01" });
  const second = await add(fixture, beans, { date: "2026-06-01" });
  const input = asPlanned(await plan(fixture, { food_id: beans, amount: 500 }));
  const apply = (changed: ApplyDeductionsInput) => () => fixture.stock.applyDeductions(fixture.home, changed);
  const before = await packages(fixture);

  const tooMuch = input.deductions.map((row) => ({ ...row, amount: row.package_id === second ? 401 : row.amount }));
  expect(await refusal(apply({ ...input, deductions: tooMuch }))).toEqual({ code: "deduction_exceeds_package", package_id: second });
  expect(await packages(fixture)).toEqual(before);

  fixture.advance(1000);
  const frozen = await fixture.stock.freezePackage(fixture.home, { movement_id: newId(MovementId), package_id: second });
  expect(await refusal(apply(input))).toEqual({ code: "package_changed_since_read", package_id: second, current_updated_at: frozen.updated_at });
  await fixture.stock.removePackage(fixture.home, { movement_id: newId(MovementId), package_id: second });
  expect(await refusal(apply(input))).toEqual({ code: "package_removed", package_id: second });
  expect((await packages(fixture))[0]).toEqual(before[0] ?? expect.unreachable("no package"));
});

test("the same cook applied twice changes nothing; applied with other amounts it is refused", async () => {
  const fixture = newFixture();
  const rice = await makeProduct(fixture, "Test Rice");
  await add(fixture, rice);
  const input = asPlanned(await plan(fixture, { food_id: rice, amount: 600 }));
  await fixture.stock.applyDeductions(fixture.home, input);
  const after = await packages(fixture);
  const shortfalls = await fixture.stock.listShortfalls(fixture.home);
  const events = await fixture.stock.listEvents(fixture.home, {});

  expect(await fixture.stock.applyDeductions(fixture.home, input)).toEqual(after);
  expect(await packages(fixture)).toEqual(after);
  expect(await fixture.stock.listShortfalls(fixture.home)).toEqual(shortfalls);
  expect(await fixture.stock.listEvents(fixture.home, {})).toEqual(events);
  expect(await refusal(() => fixture.stock.applyDeductions(fixture.home, { ...input, shortfalls: [] }))).toMatchObject({ code: "cook_applied_differently", cook_id: input.cook_id });
});

test("D11: a shortfall flags the food until it, or something inside it, is scanned in", async () => {
  const fixture = newFixture();
  const onions = makeCategory(fixture, "Test Onions");
  const red = await makeProduct(fixture, "Test Red Onion", { parents: [onions] });
  await fixture.stock.applyDeductions(fixture.home, asPlanned(await plan(fixture, { food_id: onions, amount: 200 })));

  expect(await fixture.stock.listShortfalls(fixture.home)).toMatchObject([{ food_id: onions, amount: 200_000, resolved_at: null }]);
  await add(fixture, red);
  expect(await fixture.stock.listShortfalls(fixture.home)).toEqual([]);
  const types = (await fixture.stock.listEvents(fixture.home, {})).map((event) => event.type);
  expect(types).toContain("stock.shortfall.recorded");
  expect(types).toContain("stock.shortfall.resolved");
});

/** A chili: a sealed package opened, one emptied, something short, and frozen leftovers. */
async function cooked(fixture: Fixture) {
  const beans = await makeProduct(fixture, "Test Beans", { size: 400 });
  const onions = await makeProduct(fixture, "Test Onions");
  const dish = await makeProduct(fixture, "Test Chili", { loose: true, size: null });
  await setShelfLife(fixture, beans, { opened_days: 2 });
  await setShelfLife(fixture, dish, { sealed_days: 4, frozen_days: 90 });
  const first = await add(fixture, beans, { date: "2026-05-01" });
  const second = await add(fixture, beans, { date: "2026-06-01" });
  const before = await asLeft(fixture);
  const cook = newId(CookId);
  const input = asPlanned(await plan(fixture, { food_id: beans, amount: 500 }, { food_id: onions, amount: 100 }), cook);
  await fixture.stock.applyDeductions(fixture.home, input);
  const leftovers = newId(PackageId);
  const addLeftovers = () => fixture.stock.addPackages(fixture.home, { ids: [leftovers], product_id: dish, amount: 750, frozen: true, added_via: "cook", cook_id: cook });
  await addLeftovers();
  return { beans, dish, first, second, leftovers, cook, input, before, addLeftovers };
}

test("D12: leftovers are a package of the dish with the cook's ID and a date like any other's", async () => {
  const fixture = newFixture();
  const { leftovers, cook, addLeftovers } = await cooked(fixture);

  expect(await packageOf(fixture, leftovers)).toMatchObject({ cook_id: cook, added_via: "cook", size: 750_000, remaining: 750_000, frozen: true, date: day("2026-05-30") });
  const count = (await packages(fixture)).length;
  await addLeftovers();
  expect((await packages(fixture)).length).toBe(count);
});

test("leftovers and a cook's ID go together", async () => {
  const fixture = newFixture();
  const dish = await makeProduct(fixture, "Test Chili", { loose: true, size: null });
  const add = (extra: { added_via: "cook" } | { cook_id: CookId }) => () => fixture.stock.addPackages(fixture.home, { ids: [newId(PackageId)], product_id: dish, amount: 100, date: day("2026-04-01"), ...extra });

  for (const extra of [{ added_via: "cook" as const }, { cook_id: newId(CookId) }]) {
    expect(await refusal(add(extra))).toMatchObject({ code: "invalid_input", field: "cook_id" });
  }
});

test("F8a: undo leaves every package as it was, resolves the shortfalls and takes the leftovers back, once", async () => {
  const fixture = newFixture();
  const { leftovers, cook, input, before, addLeftovers } = await cooked(fixture);
  fixture.advance(60_000);

  await fixture.stock.undoCook(fixture.home, { cook_id: cook });

  const after = await asLeft(fixture);
  expect(after.filter((row) => row.id !== leftovers)).toEqual(before);
  expect(await packageOf(fixture, leftovers)).toMatchObject({ removed_as: null });
  expect((await packageOf(fixture, leftovers)).removed_at).not.toBeNull();
  expect(await fixture.stock.listShortfalls(fixture.home)).toEqual([]);

  const events = await fixture.stock.listEvents(fixture.home, {});
  await fixture.stock.undoCook(fixture.home, { cook_id: cook });
  await fixture.stock.applyDeductions(fixture.home, input);
  await addLeftovers();
  expect(await asLeft(fixture)).toEqual(after);
  expect(await fixture.stock.listEvents(fixture.home, {})).toEqual(events);
});

test("F8a: a cook that took nothing can be undone", async () => {
  const fixture = newFixture();
  await fixture.stock.undoCook(fixture.home, { cook_id: newId(CookId) });
  expect(await fixture.stock.listEvents(fixture.home, {})).toEqual([]);
});

test("F8a: refused once a package it drew from has been removed, and nothing changes", async () => {
  const fixture = newFixture();
  const { beans, first, cook } = await cooked(fixture);
  await fixture.stock.removePackage(fixture.home, { movement_id: newId(MovementId), package_id: first });
  const before = await packages(fixture);

  expect(await refusal(() => fixture.stock.undoCook(fixture.home, { cook_id: cook }))).toEqual({ code: "cook_package_removed", package_id: first, product_id: beans });
  expect(await packages(fixture)).toEqual(before);
});

test.each([
  ["thawed", (fixture: Fixture, id: PackageId) => fixture.stock.thawPackage(fixture.home, { movement_id: newId(MovementId), package_id: id })],
  ["opened", (fixture: Fixture, id: PackageId) => fixture.stock.openPackage(fixture.home, { movement_id: newId(MovementId), package_id: id })],
  ["removed", (fixture: Fixture, id: PackageId) => fixture.stock.removePackage(fixture.home, { movement_id: newId(MovementId), package_id: id })],
  [
    "drawn from",
    async (fixture: Fixture, id: PackageId) => {
      const row = await packageOf(fixture, id);
      await fixture.stock.applyDeductions(fixture.home, { cook_id: newId(CookId), deductions: [{ package_id: id, amount: 50, expected_updated_at: row.updated_at }] });
    },
  ],
])("F8a: refused once the leftovers have been %s", async (_, touch) => {
  const fixture = newFixture();
  const { dish, leftovers, cook } = await cooked(fixture);
  await touch(fixture, leftovers);
  const before = await packages(fixture);

  expect(await refusal(() => fixture.stock.undoCook(fixture.home, { cook_id: cook }))).toEqual({ code: "cook_leftovers_touched", package_id: leftovers, product_id: dish });
  expect(await packages(fixture)).toEqual(before);
});

test("F8a: a package two cooks drew from stays open until both are undone, in either order", async () => {
  for (const firstUndone of [0, 1]) {
    const fixture = newFixture();
    const cream = await makeProduct(fixture, "Test Cream", { size: 200 });
    await setShelfLife(fixture, cream, { opened_days: 3 });
    const id = await add(fixture, cream, { date: "2026-05-01" });
    const before = await asLeft(fixture);
    const cooks = [newId(CookId), newId(CookId)];
    for (const cook of cooks) {
      await fixture.stock.applyDeductions(fixture.home, asPlanned(await plan(fixture, { food_id: cream, amount: 50 }), cook));
    }

    await fixture.stock.undoCook(fixture.home, { cook_id: cooks[firstUndone] ?? expect.unreachable("no cook") });
    expect(await packageOf(fixture, id)).toMatchObject({ remaining: 150_000, date: day("2026-03-04") });
    await fixture.stock.undoCook(fixture.home, { cook_id: cooks[1 - firstUndone] ?? expect.unreachable("no cook") });
    expect(await asLeft(fixture)).toEqual(before);
  }
});

test("F8a: a date set by freezing after the cook stays when the package is sealed again", async () => {
  const fixture = newFixture();
  const cream = await makeProduct(fixture, "Test Cream", { size: 200 });
  await setShelfLife(fixture, cream, { opened_days: 3, frozen_days: 60 });
  const id = await add(fixture, cream, { date: "2026-05-01" });
  const cook = newId(CookId);
  await fixture.stock.applyDeductions(fixture.home, asPlanned(await plan(fixture, { food_id: cream, amount: 50 }), cook));
  fixture.advance(1000);
  await fixture.stock.freezePackage(fixture.home, { movement_id: newId(MovementId), package_id: id });

  await fixture.stock.undoCook(fixture.home, { cook_id: cook });

  expect(await packageOf(fixture, id)).toMatchObject({ remaining: 200_000, opened_at: null, frozen: true, date: day("2026-04-30") });
});

test("optional lines are shared out after the required ones, and a missing one is no shortfall", async () => {
  const fixture = newFixture();
  const cheese = await makeProduct(fixture, "Test Cheese", { size: 300 });
  const only = await add(fixture, cheese);

  const planned = await plan(fixture, { food_id: cheese, amount: 100, optional: true }, { food_id: cheese, amount: 250 });
  expect(taken(planned)).toEqual([{ food: cheese, from: [[only, 300]], short: 0 }]);

  const short = await plan(fixture, { food_id: cheese, amount: 100, optional: true }, { food_id: cheese, amount: 350 });
  expect(taken(short)).toEqual([{ food: cheese, from: [[only, 300]], short: 50 }]);

  const absent = await makeProduct(fixture, "Test Parsley");
  expect(taken(await plan(fixture, { food_id: absent, amount: 20, optional: true }))).toEqual([{ food: absent, from: [], short: 0 }]);
});

test("F8a: asking whether a cook can be undone writes nothing and gives the reason undo would", async () => {
  const fixture = newFixture();
  const rice = await makeProduct(fixture, "Test Rice", { size: 500 });
  const only = await add(fixture, rice);
  const input = asPlanned(await plan(fixture, { food_id: rice, amount: 100 }));
  await fixture.stock.applyDeductions(fixture.home, input);
  const before = await packages(fixture);

  expect(await fixture.stock.checkUndoCook(fixture.home, { cook_id: input.cook_id })).toBeNull();
  expect(await packages(fixture)).toEqual(before);

  await fixture.stock.removePackage(fixture.home, { movement_id: newId(MovementId), package_id: only });
  expect(await fixture.stock.checkUndoCook(fixture.home, { cook_id: input.cook_id })).toEqual({ code: "cook_package_removed", package_id: only, product_id: rice });
});

test("D12: leftovers keep the default date as a default, and adding them again after they were frozen changes nothing", async () => {
  const fixture = newFixture();
  const dish = await makeProduct(fixture, "Test Dish", { loose: true });
  await setShelfLife(fixture, dish, { date_type: "best_before", frozen_days: 90 });
  const id = newId(PackageId);
  const input = { ids: [id], product_id: dish, amount: 750, date: day("2026-03-04"), added_via: "cook" as const, cook_id: newId(CookId), date_is_default: true };

  const [added] = await fixture.stock.addPackages(fixture.home, input);
  expect(added?.date_origin).toBe("default");
  await fixture.stock.freezePackage(fixture.home, { movement_id: newId(MovementId), package_id: id });
  const [again] = await fixture.stock.addPackages(fixture.home, input);
  expect(again?.frozen).toBe(true);
  expect(await packages(fixture)).toHaveLength(1);
});

/** What a plan says of the dates of what it takes, as `[package, past, optional]`. */
function dates(planned: DeductionPlan) {
  return planned.foods.flatMap((food) => (food.status === "stocked" ? food.deductions.map((entry) => [entry.package.id, entry.past, entry.optional]) : []));
}

// The clock stands at 2026-03-01: a date before that has passed.
test("D7a: a package past its date is left alone while the others cover the batch, a frozen one included", async () => {
  const fixture = newFixture();
  const tomatoes = await makeProduct(fixture, "Test Tomatoes", { size: 400 });
  const old = await add(fixture, tomatoes, { date: "2026-02-28" });
  const today = await add(fixture, tomatoes, { date: "2026-03-01" });
  const frozen = await add(fixture, tomatoes, { date: "2026-05-01", frozen: true });

  const covered = await plan(fixture, { food_id: tomatoes, amount: 700 });
  expect(taken(covered)).toEqual([{ food: tomatoes, from: [[today, 400], [frozen, 300]], short: 0 }]);
  expect(dates(covered)).toEqual([[today, null, false], [frozen, null, false]]);

  const relying = await plan(fixture, { food_id: tomatoes, amount: 900 });
  expect(taken(relying)).toEqual([{ food: tomatoes, from: [[today, 400], [frozen, 400], [old, 100]], short: 0 }]);
  expect(dates(relying).at(-1)).toEqual([old, "overdue", false]);
});

test("D7a: another food's share is moved before a package past its date is used", async () => {
  const fixture = newFixture();
  const greens = makeCategory(fixture, "Test Greens");
  const roots = makeCategory(fixture, "Test Roots");
  const beet = await makeProduct(fixture, "Test Beet", { size: 100, parents: [greens, roots] });
  const kale = await makeProduct(fixture, "Test Kale", { size: 100, parents: [greens] });
  const carrot = await makeProduct(fixture, "Test Carrot", { size: 100, parents: [roots] });
  const beets = await add(fixture, beet, { date: "2026-03-05" });
  const kales = await add(fixture, kale, { date: "2026-04-01" });
  await add(fixture, carrot, { date: "2026-02-01" });
  // The greens would take the beet first; the roots then have only an old carrot, unless the greens take the kale.
  expect(taken(await plan(fixture, { food_id: greens, amount: 100 }, { food_id: roots, amount: 100 }))).toEqual([
    { food: greens, from: [[kales, 100]], short: 0 },
    { food: roots, from: [[beets, 100]], short: 0 },
  ]);
});

test("C1, D7a: what a passed date means follows the date type; a food that doesn't expire has none", async () => {
  const fixture = newFixture();
  const chicken = await makeProduct(fixture, "Test Chicken", { size: 100, dateType: "use_by" });
  const salt = await makeProduct(fixture, "Test Salt", { size: 100 });
  const flour = await makeProduct(fixture, "Test Flour", { size: 100 });
  const [first, second, third] = [await add(fixture, chicken, { date: "2026-02-01" }), await add(fixture, salt, { date: "2026-02-01" }), await add(fixture, flour, { date: "2026-02-01" })];
  await setShelfLife(fixture, salt, { date_type: "none" });
  await setShelfLife(fixture, flour, { date_type: null });
  const planned = await plan(fixture, { food_id: chicken, amount: 50 }, { food_id: salt, amount: 50 }, { food_id: flour, amount: 50, optional: true });
  expect(dates(planned)).toEqual([[first, "expired", false], [second, null, false], [third, "unknown_type", true]]);
});

test("D7a: a package the person won't use is left out, and what is then missing is short", async () => {
  const fixture = newFixture();
  const tomatoes = await makeProduct(fixture, "Test Tomatoes", { size: 400 });
  const older = await add(fixture, tomatoes, { date: "2026-01-01" });
  const old = await add(fixture, tomatoes, { date: "2026-02-01" });
  const lines = [{ food_id: tomatoes, amount: 300 }];
  expect(taken(await fixture.stock.planDeductions(fixture.home, { lines, without: [older] }))).toEqual([{ food: tomatoes, from: [[old, 300]], short: 0 }]);
  expect(taken(await fixture.stock.planDeductions(fixture.home, { lines, without: [older, old] }))).toEqual([{ food: tomatoes, from: [], short: 300 }]);
});

test("D7a: taking from a package past its date is refused until the person has said to use it", async () => {
  const fixture = newFixture();
  const tomatoes = await makeProduct(fixture, "Test Tomatoes", { size: 400 });
  const old = await add(fixture, tomatoes, { date: "2026-02-01" });
  const before = await asLeft(fixture);
  const input = asPlanned(await plan(fixture, { food_id: tomatoes, amount: 100 }));
  expect(await refusal(() => fixture.stock.applyDeductions(fixture.home, input))).toEqual({ code: "package_past_date", package_id: old, product_id: tomatoes });
  expect(await asLeft(fixture)).toEqual(before);

  await fixture.stock.applyDeductions(fixture.home, { ...input, past_date_ok: [old] });
  expect((await packageOf(fixture, old)).remaining / 1000).toBe(300);
});
