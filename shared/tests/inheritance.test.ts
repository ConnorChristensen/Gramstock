// Tests of the inheritance rule (ERD section 7, B6): the four cases in order (own value, nearest category,
// the household's pick among tied categories, unresolved conflict), plus the edges around them.
import { expect, test } from "bun:test";
import { FoodId } from "../src/ids.ts";
import { InheritanceError, resolveInherited } from "../src/inheritance.ts";
import type { Ancestor } from "../src/inheritance.ts";

/** A food ID with a fixed, readable value: `id(7)` always sorts after `id(3)`. */
const id = (n: number): FoodId => FoodId.parse(`01900000-0000-7000-8000-${String(n).padStart(12, "0")}`);

const FOOD = id(1);
const CHEESES = id(10);
const DAIRY = id(11);
const SNACKS = id(12);
const PANTRY = id(13);

const above = (...entries: [FoodId, number][]): Ancestor[] => entries.map(([category, distance]) => ({ category, distance }));

// Case 1
test("the food's own value wins over every category", () => {
  const result = resolveInherited({
    food: FOOD,
    ancestors: above([CHEESES, 1], [DAIRY, 2]),
    values: new Map([
      [FOOD, 30],
      [CHEESES, 14],
      [DAIRY, 7],
    ]),
  });
  expect(result).toEqual({ kind: "own", value: 30 });
});

test("the food's own value wins even over a household pick", () => {
  const result = resolveInherited({
    food: FOOD,
    ancestors: above([CHEESES, 1], [SNACKS, 1]),
    values: new Map([
      [FOOD, 30],
      [CHEESES, 14],
      [SNACKS, 7],
    ]),
    choice: SNACKS,
  });
  expect(result.kind).toBe("own");
});

// Case 2
test("with no own value, the nearest category that sets it applies", () => {
  const result = resolveInherited({
    food: FOOD,
    ancestors: above([CHEESES, 1], [DAIRY, 2]),
    values: new Map([
      [CHEESES, 14],
      [DAIRY, 7],
    ]),
  });
  expect(result).toEqual({ kind: "inherited", value: 14, from: CHEESES, distance: 1 });
});

test("a nearer category that leaves it unset does not block a farther one", () => {
  const result = resolveInherited({
    food: FOOD,
    ancestors: above([CHEESES, 1], [DAIRY, 2]),
    values: new Map([[DAIRY, 7]]),
  });
  expect(result).toEqual({ kind: "inherited", value: 7, from: DAIRY, distance: 2 });
});

test("two parents that agree are not a conflict", () => {
  const result = resolveInherited({
    food: FOOD,
    ancestors: above([CHEESES, 1], [SNACKS, 1]),
    values: new Map([
      [CHEESES, 14],
      [SNACKS, 14],
    ]),
  });
  expect(result).toEqual({ kind: "inherited", value: 14, from: CHEESES, distance: 1 });
});

test("a category reached by two paths counts once, at its shortest distance", () => {
  const result = resolveInherited({
    food: FOOD,
    ancestors: above([DAIRY, 3], [CHEESES, 1], [DAIRY, 2]),
    values: new Map([[DAIRY, 7]]),
  });
  expect(result).toEqual({ kind: "inherited", value: 7, from: DAIRY, distance: 2 });
});

test("a farther category does not take part in a tie at the nearer distance", () => {
  const result = resolveInherited({
    food: FOOD,
    ancestors: above([CHEESES, 1], [SNACKS, 2]),
    values: new Map([
      [CHEESES, 14],
      [SNACKS, 7],
    ]),
  });
  expect(result.kind).toBe("inherited");
});

test("values that are objects are compared by content", () => {
  const result = resolveInherited({
    food: FOOD,
    ancestors: above([CHEESES, 1], [SNACKS, 1]),
    values: new Map([
      [CHEESES, { sealedDays: 14, openedDays: [3, 5] }],
      [SNACKS, { sealedDays: 14, openedDays: [3, 5] }],
    ]),
  });
  expect(result.kind).toBe("inherited");
});

// Case 3
test("two parents that disagree: the household's pick decides", () => {
  const values = new Map([
    [CHEESES, 14],
    [SNACKS, 7],
  ]);
  const ancestors = above([CHEESES, 1], [SNACKS, 1]);
  expect(resolveInherited({ food: FOOD, ancestors, values, choice: SNACKS })).toEqual({
    kind: "chosen",
    value: 7,
    from: SNACKS,
    distance: 1,
  });
  expect(resolveInherited({ food: FOOD, ancestors, values, choice: CHEESES })).toEqual({
    kind: "chosen",
    value: 14,
    from: CHEESES,
    distance: 1,
  });
});

test("in a three-way tie, two agreeing and one not is still a disagreement", () => {
  const result = resolveInherited({
    food: FOOD,
    ancestors: above([CHEESES, 1], [SNACKS, 1], [PANTRY, 1]),
    values: new Map([
      [CHEESES, 14],
      [SNACKS, 14],
      [PANTRY, 7],
    ]),
    choice: PANTRY,
  });
  expect(result).toEqual({ kind: "chosen", value: 7, from: PANTRY, distance: 1 });
});

// Case 4
test("two parents that disagree and nobody picked: a conflict, with no value", () => {
  const result = resolveInherited({
    food: FOOD,
    ancestors: above([SNACKS, 1], [CHEESES, 1]),
    values: new Map([
      [CHEESES, 14],
      [SNACKS, 7],
    ]),
  });
  expect(result).toEqual({
    kind: "conflict",
    distance: 1,
    candidates: [
      { category: CHEESES, value: 14 },
      { category: SNACKS, value: 7 },
    ],
    staleChoice: null,
  });
  expect("value" in result).toBe(false);
});

test("a pick that is no longer one of the tied categories is ignored and reported, not applied", () => {
  const result = resolveInherited({
    food: FOOD,
    ancestors: above([CHEESES, 1], [SNACKS, 1], [DAIRY, 2]),
    values: new Map([
      [CHEESES, 14],
      [SNACKS, 7],
      [DAIRY, 3],
    ]),
    choice: DAIRY, // farther than the tie, so not a candidate
  });
  expect(result.kind).toBe("conflict");
  expect(result.kind === "conflict" ? result.staleChoice : null).toBe(DAIRY);
});

test("a conflict at a farther distance is found when the nearer categories set nothing", () => {
  const result = resolveInherited({
    food: FOOD,
    ancestors: above([PANTRY, 1], [CHEESES, 2], [SNACKS, 2]),
    values: new Map([
      [CHEESES, 14],
      [SNACKS, 7],
    ]),
  });
  expect(result.kind === "conflict" ? result.distance : null).toBe(2);
});

test("a custom equality decides what counts as agreeing", () => {
  const result = resolveInherited({
    food: FOOD,
    ancestors: above([CHEESES, 1], [SNACKS, 1]),
    values: new Map([
      [CHEESES, 14],
      [SNACKS, 15],
    ]),
    equals: (a, b) => Math.abs(a - b) <= 1,
  });
  expect(result.kind).toBe("inherited");
});

// Nothing set
test("nothing set anywhere: unset", () => {
  expect(resolveInherited({ food: FOOD, ancestors: above([CHEESES, 1]), values: new Map() })).toEqual({ kind: "unset" });
  expect(resolveInherited({ food: FOOD, ancestors: [], values: new Map<FoodId, number>() })).toEqual({ kind: "unset" });
});

test("a value of zero or an empty string is a value, not unset", () => {
  expect(resolveInherited({ food: FOOD, ancestors: above([CHEESES, 1]), values: new Map([[CHEESES, 0]]) }).kind).toBe("inherited");
  expect(resolveInherited({ food: FOOD, ancestors: [], values: new Map([[FOOD, ""]]) }).kind).toBe("own");
});

// Bad input
test("a distance that is not a whole number of at least 1 is refused", () => {
  for (const distance of [0, -1, 1.5, Number.NaN]) {
    expect(() => resolveInherited({ food: FOOD, ancestors: above([CHEESES, distance]), values: new Map() })).toThrow(InheritanceError);
  }
});

test("a food listed among its own ancestors is refused", () => {
  const run = () => resolveInherited({ food: FOOD, ancestors: above([FOOD, 1]), values: new Map([[FOOD, 1]]) });
  expect(run).toThrow(InheritanceError);
  try {
    run();
  } catch (error) {
    expect(error instanceof InheritanceError ? error.code : null).toBe("food_is_its_own_ancestor");
  }
});
