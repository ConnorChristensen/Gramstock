// E12: what stock has for a template's page: each food's amounts, what counts and what doesn't, the order, the
// multiplier, and that it agrees with "cookable now".
import { expect, test } from "bun:test";
import type { TemplatePartInput } from "@gramstock/recipes-contract/inputs";
import { createMemoryStorage } from "@gramstock/recipes-memory/memory-storage";
import { gram } from "@gramstock/shared/amounts/gram";
import { MAX_AMOUNT } from "@gramstock/shared/amounts/shared";
import { LocalDate } from "@gramstock/shared/dates";
import { FoodId, newId, RecipeTemplateId, RecipeTemplatePartId } from "@gramstock/shared/ids";
import { earliestOf } from "../src/bowl.ts";
import { createRecipes } from "../src/recipes.ts";
import { contextFor, draft, inputOf, make, newFixture, refusal } from "./support.ts";
import type { Fixture } from "./support.ts";

type Allowed = readonly (readonly [FoodId, number])[];

/** A part of several foods, each with its own amount. */
function part(allowed: Allowed, options: { min_count?: number; max_count?: number } = {}): TemplatePartInput & { id: RecipeTemplatePartId } {
  return { kind: "several_foods", id: newId(RecipeTemplatePartId), name: "Test Part", min_count: 1, max_count: 1, choices: allowed.map(([food_id, amount_each]) => ({ food_id, amount_each })), ...options };
}

async function template(fixture: Fixture, ...parts: (TemplatePartInput & { id: RecipeTemplatePartId })[]) {
  const id = newId(RecipeTemplateId);
  await fixture.recipes.createTemplate(fixture.home, { id, name: "Test Bowl", parts });
  const check = async (times?: number) => (await fixture.recipes.checkTemplateStock(fixture.home, { id, times })) ?? expect.unreachable("there is stock");
  /** The same as the recipe list says, at 1x. */
  const listed = async () => (await fixture.recipes.cookableNow(fixture.home))?.templates.find((row) => row.template_id === id)?.missing;
  return { id, parts, check, listed };
}

test("the multiplier scales each amount, and a part falls short once no food covers it", async () => {
  const fixture = newFixture();
  const [rice, soy] = [fixture.catalog.product("Test Rice"), fixture.catalog.product("Test Soy", "ml")];
  fixture.stock.put(rice, 120);
  fixture.stock.put(soy, 5);
  const [first, second] = [part([[rice, 80]]), part([[soy, 7]])];
  const { check, listed } = await template(fixture, first, second);
  const once = await check();
  expect(once.today).toBe(LocalDate.parse("2026-03-01"));
  expect(once.missing).toEqual([second.id]);
  expect(await listed()).toEqual(once.missing);
  expect(once.parts.map((row) => row.id)).toEqual([first.id, second.id]);
  expect(once.parts[0]?.foods).toEqual([{ food_id: rice, need: gram.of(80), in_stock: gram.of(120), frozen: gram.of(0), relies_on: "fresh", date: null, date_origin: null, past: null, missing: [], expired: null }]);
  expect((await check(1.5)).missing).toEqual([second.id]);
  expect((await check(1.501)).missing).toEqual([first.id, second.id]);
  expect((await check(0.5)).missing).toEqual([]);
  // 7 × 1.1 isn't exactly 7.7 to a computer.
  expect((await check(1.1)).parts[1]?.foods[0]).toMatchObject({ need: 7_700, relies_on: null, missing: [soy] });
});

test("a multiplier that isn't above 0, has too many decimals or makes too much is refused", async () => {
  const fixture = newFixture();
  const { check } = await template(fixture, part([[fixture.catalog.product("Test Rice"), 80]]));
  expect(await refusal(() => check(0))).toEqual({ code: "invalid_input", field: "times", reason: "too_small" });
  expect(await refusal(() => check(-1))).toEqual({ code: "invalid_amount", field: "times", reason: "negative_amount" });
  expect(await refusal(() => check(1.0001))).toEqual({ code: "invalid_amount", field: "times", reason: "too_many_decimals" });
  expect(await refusal(() => check(MAX_AMOUNT))).toEqual({ code: "invalid_amount", field: "times", reason: "amount_too_large" });
});

test("foods are in planning's order, and an expired one is last and never counts", async () => {
  const fixture = newFixture();
  const { catalog, stock } = fixture;
  const food = (name: string, amount: number, date: string | null, frozen = 0, past: "expired" | "overdue" | null = null) => {
    const id = catalog.product(name);
    stock.put(id, amount, frozen, past);
    if (date !== null) {
      stock.dated(id, date);
    }
    return id;
  };
  const expired = food("Test A", 100, "2026-02-20", 0, "expired");
  const short = food("Test B", 60, "2026-03-02");
  const overdue = food("Test C", 100, "2026-02-27", 0, "overdue");
  const frozen = food("Test D", 100, "2026-03-03", 100);
  const later = food("Test E", 100, "2026-03-20");
  const sooner = food("Test F", 100, "2026-03-04");
  const { check, listed, parts } = await template(fixture, part([expired, short, overdue, frozen, later, sooner].map((id) => [id, 80])), part([[expired, 80]]), part([[overdue, 80]]));
  const found = await check();
  expect(found.parts[0]?.foods.map((row) => row.food_id)).toEqual([sooner, later, frozen, overdue, short, expired]);
  expect(found.parts[0]?.foods.map((row) => row.relies_on)).toEqual(["fresh", "fresh", "frozen", "past_date", null, null]);
  expect(found.parts[0]?.foods[2]).toMatchObject({ frozen: 100_000, in_stock: 100_000 });
  expect(found.parts[2]?.foods).toMatchObject([{ past: "overdue", date: "2026-02-27", in_stock: 100_000, expired: null }]);
  expect(found.parts[1]?.foods).toMatchObject([{ past: null, date: null, in_stock: 0, relies_on: null, expired: { amount: 100_000, date: "2026-02-20" } }]);
  expect(found.missing).toEqual([parts[1]?.id ?? expect.unreachable("no such part")]);
  expect(await listed()).toEqual(found.missing);
});

test("of a category, only the expired product is left out of what counts", async () => {
  const fixture = newFixture();
  const { catalog, stock } = fixture;
  const [old, fresh] = [catalog.product("Test Old Rice"), catalog.product("Test New Rice")];
  const rice = catalog.category("Test Rice", [old, fresh]);
  stock.put(old, 50, 0, "expired");
  stock.dated(old, "2026-02-20");
  stock.put(fresh, 70);
  const { check, listed } = await template(fixture, part([[rice, 80]]));
  const found = await check();
  expect(found.parts[0]?.foods).toMatchObject([{ in_stock: 70_000, relies_on: null, missing: [rice], expired: { amount: 50_000, date: "2026-02-20" } }]);
  expect(await listed()).toEqual(found.missing);
});

test("two parts can each count a food that is enough for one of them, but one is missing", async () => {
  const fixture = newFixture();
  const rice = fixture.catalog.product("Test Rice");
  fixture.stock.put(rice, 100);
  const [first, second] = [part([[rice, 80]]), part([[rice, 80]])];
  const { check, listed } = await template(fixture, first, second);
  const found = await check();
  expect(found.parts.map((row) => row.foods[0]?.relies_on)).toEqual(["fresh", "fresh"]);
  expect(found.missing).toEqual([second.id]);
  expect(await listed()).toEqual(found.missing);
});

test("a category and a product in it don't fill two places of one part", async () => {
  const fixture = newFixture();
  const spinach = fixture.catalog.product("Test Spinach");
  const greens = fixture.catalog.category("Test Greens", [spinach]);
  fixture.stock.put(spinach, 500);
  const both = part([[spinach, 80], [greens, 80]], { min_count: 2, max_count: 2 });
  const { check, listed } = await template(fixture, both);
  expect((await check()).missing).toEqual([both.id]);
  expect(await listed()).toEqual([both.id]);
});

test("a food never stocked and a dish that can be made count; a dish in a loop has only its own stock", async () => {
  const fixture = newFixture();
  const { catalog, stock, recipes, home } = fixture;
  const [water, soy] = [catalog.product("Test Water"), catalog.product("Test Soy")];
  stock.neverStocked(water);
  stock.put(soy, 100);
  const sauce = await make(fixture, "Test Sauce", [[soy, 100]]);
  const dish = sauce.recipe.output_food_id;
  const { check, listed } = await template(fixture, part([[water, 200]]), part([[dish, 30]]));
  const found = await check();
  expect(found.missing).toEqual([]);
  expect(found.parts.map((row) => row.foods[0])).toMatchObject([{ in_stock: null, relies_on: "fresh" }, { in_stock: 0, relies_on: "fresh", missing: [] }]);

  // A category put into the recipe, which then gets its own dish, closes the loop.
  const sauces = catalog.category("Test Sauces");
  const line = draft("", [[sauces, 10]]).ingredients[0] ?? expect.unreachable("no line");
  const input = inputOf(sauce);
  await recipes.updateRecipe(home, { ...input, ingredients: [...input.ingredients, { ...line, step_id: input.steps[0]?.id ?? expect.unreachable("no step") }] });
  catalog.link(sauces, dish);
  expect((await check()).parts[1]?.foods[0]).toMatchObject({ in_stock: 0, relies_on: null, missing: [dish] });
  expect((await check()).missing).toEqual((await listed()) ?? null);
});

test("a part with a minimum of 0 is said, but never missing", async () => {
  const fixture = newFixture();
  const seeds = fixture.catalog.product("Test Seeds");
  const { check } = await template(fixture, part([[seeds, 5]], { min_count: 0 }));
  expect(await check()).toMatchObject({ missing: [], parts: [{ foods: [{ food_id: seeds, in_stock: 0, relies_on: null }] }] });
});

test("a deleted food is left out, and a deleted template is refused", async () => {
  const fixture = newFixture();
  const [rice, tofu] = [fixture.catalog.product("Test Rice"), fixture.catalog.product("Test Tofu")];
  fixture.stock.put(rice, 100);
  const { id, parts, check, listed } = await template(fixture, part([[rice, 80], [tofu, 80]]));
  fixture.catalog.remove(rice);
  const found = await check();
  expect(found.parts[0]?.foods.map((row) => row.food_id)).toEqual([tofu]);
  expect(found.missing).toEqual(parts.map((row) => row.id));
  expect(await listed()).toEqual(found.missing);
  await fixture.recipes.archiveTemplate(fixture.home, { id });
  expect(await refusal(() => check())).toEqual({ code: "template_archived", template_id: id });
});

test("it is null without stock, and needs both permissions", async () => {
  const fixture = newFixture();
  const { id } = await template(fixture, part([[fixture.catalog.product("Test Rice"), 80]]));
  const alone = createRecipes({ storage: createMemoryStorage(), catalog: fixture.catalog });
  expect(await alone.checkTemplateStock(fixture.home, { id })).toBeNull();
  expect(await refusal(() => fixture.recipes.checkTemplateStock(contextFor(["catalog:read", "stock:read"]), { id }))).toEqual({ code: "permission_denied", permission: "recipes:read" });
  expect(await refusal(() => fixture.recipes.checkTemplateStock(contextFor(["recipes:read", "catalog:read"]), { id }))).toEqual({ code: "permission_denied", permission: "stock:read" });
});

test("C11: a part's date counts as worked out only when every package with it was", () => {
  const lot = (date: string, date_origin: "default" | "printed") => ({ product_id: newId(FoodId), amount: gram.of(1), date: LocalDate.parse(date), date_origin, frozen: false, past_today: null, past: null });
  expect(earliestOf([lot("2026-03-05", "default"), lot("2026-03-09", "printed")])).toEqual({ date: LocalDate.parse("2026-03-05"), date_origin: "default" });
  expect(earliestOf([lot("2026-03-05", "default"), lot("2026-03-05", "printed")])).toEqual({ date: LocalDate.parse("2026-03-05"), date_origin: "printed" });
  expect(earliestOf([])).toEqual({ date: null, date_origin: null });
});
