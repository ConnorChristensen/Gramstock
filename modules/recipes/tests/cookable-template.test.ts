// E8, E12: which parts of a template stock can't fill, as a pure function on made-up stock.
import { expect, test } from "bun:test";
import type { AvailableView } from "@gramstock/stock-contract/inputs";
import { gram, Grams } from "@gramstock/shared/amounts/gram";
import { Timestamp } from "@gramstock/shared/dates";
import { FoodId, newId, RecipeId, RecipeIngredientId, RecipeStepId, RecipeTemplatePartId } from "@gramstock/shared/ids";
import type { Dish } from "../src/cookable.ts";
import { unfilledParts } from "../src/cookable-template.ts";
import type { PartToFill } from "../src/cookable-template.ts";

const AT = Timestamp.parse("2026-02-01T09:00:00.000Z");

/** Stock in grams by product, with categories over them, and dishes made of some. */
class Kitchen {
  private readonly held = new Map<FoodId, number>();
  private readonly views = new Map<FoodId, () => AvailableView>();
  readonly dishes = new Map<FoodId, Dish>();

  product(grams: number): FoodId {
    const id = newId(FoodId);
    this.held.set(id, grams);
    return this.over(id, [id]);
  }

  category(...members: FoodId[]): FoodId {
    return this.over(newId(FoodId), members);
  }

  neverStocked(): FoodId {
    const id = newId(FoodId);
    this.views.set(id, () => ({ status: "not_stocked", food_id: id }));
    return id;
  }

  /** 100 g of a dish takes 100 g of this food. */
  dish(grams: number, from: FoodId): FoodId {
    const id = this.product(grams);
    const line = { id: newId(RecipeIngredientId), recipe_id: newId(RecipeId), step_id: newId(RecipeStepId), position: 0, food_id: from, amount: gram.of(100), optional: false, note: null, created_at: AT, updated_at: AT };
    this.dishes.set(id, { ingredients: [line], finished: gram.of(100) });
    return id;
  }

  private over(id: FoodId, members: readonly FoodId[]): FoodId {
    this.views.set(id, () => {
      const holdings = members.flatMap((product_id) => {
        const grams = this.held.get(product_id) ?? 0;
        return grams === 0 ? [] : [{ product_id, amount: gram.of(grams), frozen: gram.of(0), own_amount: gram.of(grams) }];
      });
      const amount = Grams.parse(holdings.reduce((sum, holding) => sum + holding.amount, 0));
      return { status: "stocked", food_id: id, measure: "g", amount, packages: holdings.length, probably_empty: 0, left_out: [], holdings };
    });
    return id;
  }

  /** The places of the parts that can't be filled, from 0. */
  missing(parts: readonly PartToFill[], tries?: number): number[] | null {
    const found = unfilledParts(parts, this.dishes, new Map([...this.views].map(([id, view]) => [id, view()])), tries);
    return found === null ? null : found.map((id) => parts.findIndex((part) => part.id === id));
  }
}

function part(picks: number, ...choices: (readonly [FoodId, number])[]): PartToFill {
  return { id: newId(RecipeTemplatePartId), picks, choices: choices.map(([food, grams]) => ({ food, amount: gram.of(grams) })) };
}

test("a part is filled by any one of its foods with enough for one person", () => {
  const kitchen = new Kitchen();
  const [salmon, tofu, none] = [kitchen.product(100), kitchen.product(150), kitchen.product(0)];
  expect(kitchen.missing([part(1, [none, 150], [salmon, 150], [tofu, 150])])).toEqual([]);
  expect(kitchen.missing([part(1, [none, 150], [salmon, 150]), part(1, [tofu, 150])])).toEqual([0]);
  expect(kitchen.missing([])).toEqual([]);
});

test("a part that asks for two and has one is one missing part", () => {
  const kitchen = new Kitchen();
  const [peas, corn] = [kitchen.product(500), kitchen.product(0)];
  expect(kitchen.missing([part(2, [peas, 80], [corn, 80])])).toEqual([0]);
});

test("one food doesn't serve two parts with the same grams, and the later part falls short", () => {
  const kitchen = new Kitchen();
  const egg = kitchen.product(100);
  expect(kitchen.missing([part(1, [egg, 60]), part(1, [egg, 60])])).toEqual([1]);
  expect(kitchen.missing([part(1, [egg, 50]), part(1, [egg, 50])])).toEqual([]);
});

test("another combination is tried before a part is called missing", () => {
  const kitchen = new Kitchen();
  const [egg, tofu, kale] = [kitchen.product(60), kitchen.product(60), kitchen.product(60)];
  // The first part would take the egg, which is all the second can use; the third pushes it on to the kale.
  expect(kitchen.missing([part(1, [egg, 60], [tofu, 60], [kale, 60]), part(1, [egg, 60]), part(1, [tofu, 60])])).toEqual([]);
  expect(kitchen.missing([part(1, [egg, 60], [tofu, 60]), part(1, [egg, 60]), part(1, [tofu, 60])])).toEqual([2]);
});

test("two foods of one part come from different products", () => {
  const kitchen = new Kitchen();
  const [spinach, kale] = [kitchen.product(500), kitchen.product(0)];
  const greens = kitchen.category(spinach, kale);
  expect(kitchen.missing([part(2, [spinach, 80], [greens, 80])])).toEqual([0]);
  // Two parts may share a product, as long as there is enough for both.
  expect(kitchen.missing([part(1, [spinach, 80]), part(1, [greens, 80])])).toEqual([]);

  const more = new Kitchen();
  const [leaf, chard] = [more.product(500), more.product(80)];
  const leaves = more.category(leaf, chard);
  expect(more.missing([part(2, [leaves, 80], [leaf, 80])])).toEqual([]);
  expect(more.missing([part(2, [leaves, 90], [leaf, 80])])).toEqual([0]);
});

test("two categories that overlap share their products out between them", () => {
  const kitchen = new Kitchen();
  const [a, b, c] = [kitchen.product(80), kitchen.product(80), kitchen.product(80)];
  const [all, some] = [kitchen.category(a, b, c), kitchen.category(b, c)];
  expect(kitchen.missing([part(2, [some, 160], [all, 80])])).toEqual([]);
  expect(kitchen.missing([part(2, [some, 80], [all, 160])])).toEqual([]);
  expect(kitchen.missing([part(2, [some, 160], [all, 90])])).toEqual([0]);
  // A category that leaves a product to one part's other food can still use it for another part.
  expect(kitchen.missing([part(2, [some, 80], [b, 80]), part(1, [c, 80])])).toEqual([1]);
});

test("a recipe counts through its ingredients, which other parts may need too", () => {
  const kitchen = new Kitchen();
  const tomatoes = kitchen.product(100);
  const sauce = kitchen.dish(30, tomatoes);
  expect(kitchen.missing([part(1, [sauce, 100])])).toEqual([]);
  // 70 g of the tomatoes go into the sauce.
  expect(kitchen.missing([part(1, [sauce, 100]), part(1, [tomatoes, 30])])).toEqual([]);
  expect(kitchen.missing([part(1, [sauce, 100]), part(1, [tomatoes, 40])])).toEqual([1]);
});

test("a food that is never stocked is always there", () => {
  const kitchen = new Kitchen();
  const water = kitchen.neverStocked();
  expect(kitchen.missing([part(1, [water, 200]), part(1, [water, 200])])).toEqual([]);
});

test("too many combinations say nothing; parts that don't compete cost none", () => {
  const kitchen = new Kitchen();
  const shared = Array.from({ length: 12 }, () => kitchen.product(50));
  const choices = shared.map((food) => [food, 50] as const);
  // 13 places for 12 foods: every way of sharing them out fails.
  const crowded = Array.from({ length: 13 }, () => part(1, ...choices));
  expect(kitchen.missing(crowded)).toBeNull();
  expect(kitchen.missing(crowded.slice(0, 12))).toEqual([]);
  const own = Array.from({ length: 50 }, () => part(1, [kitchen.product(50), 50], [kitchen.product(50), 50]));
  expect(kitchen.missing(own, 0)).toEqual([]);
});
