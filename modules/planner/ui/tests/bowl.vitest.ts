// Which food is in each place of a bowl once some are swapped, and after it is filled again (F14).
import { expect, test } from "vitest";
import { FilledTemplateWire } from "@gramstock/recipes-contract/wire";
import { FoodId } from "@gramstock/shared/ids";
import { missingFrom, partsToSend, placesOf, type Swaps } from "../src/bowl.ts";

const uuid = (number: number) => `01900000-0000-7000-8000-${String(number).padStart(12, "0")}`;
const food = (number: number) => FoodId.parse(uuid(100 + number));
const VERSION = "2026-03-01T09:00:00.000Z";

/** One part of foods 1 to 4, of which 4 isn't in the house. */
const filled = (picks: number[], options: { count?: number; min?: number; max?: number } = {}) =>
  FilledTemplateWire.parse({
    template: { id: uuid(1), name: "Test Bowl", archived_at: null, created_at: VERSION, updated_at: VERSION },
    parts: [
      {
        id: uuid(2),
        kind: "several_foods",
        category_id: null,
        name: "Test Vegetables",
        min_count: options.min ?? options.count ?? 2,
        max_count: options.max ?? options.count ?? 2,
        picks: picks.map(food),
        choices: [1, 2, 3, 4].map((number) => ({ food_id: food(number), each: 80, need: 80, in_stock: 500, left: number === 4 ? 0 : 500, relies_on: number === 4 ? null : "fresh", date: null, date_origin: null, missing: number === 4 ? [food(4)] : [] })),
      },
    ],
  });

const swapped = (...places: [number, number | null][]): Swaps => new Map(places.map(([place, to]) => [`${uuid(2)}/${String(place)}`, to === null ? null : food(to)]));
const foods = (bowl: ReturnType<typeof placesOf>) => bowl[0]?.places.map((place) => (place.choice === null ? null : place.choice.food_id));

test("a swap changes its own place, and a food in one place isn't offered in another", () => {
  const bowl = placesOf(filled([1, 2]), swapped([1, 4]));
  expect(foods(bowl)).toEqual([food(1), food(4)]);
  expect(bowl[0]?.places.map((place) => [place.swapped, place.options.map((choice) => choice.food_id)])).toEqual([
    [false, [food(1), food(2), food(3)]],
    [true, [food(2), food(3), food(4)]],
  ]);
  expect(missingFrom(bowl)).toEqual([food(4)]);
  expect(partsToSend(bowl)).toEqual([{ part_id: uuid(2), food_ids: [food(1), food(4)] }]);
});

test("when a refilled bowl picks the food of a swap, the swap keeps it and its place takes the next", () => {
  expect(foods(placesOf(filled([3, 2]), swapped([1, 3])))).toEqual([food(2), food(3)]);
  expect(foods(placesOf(filled([1, 3]), swapped([0, 3])))).toEqual([food(3), food(1)]);
  // A place never takes what a later one was filled with.
  expect(foods(placesOf(filled([1, 2, 3], { count: 3 }), swapped([2, 1])))).toEqual([food(3), food(2), food(1)]);
});

test("a place is left out only while the part keeps its minimum, and empty places stay empty", () => {
  expect(foods(placesOf(filled([1, 2]), swapped([0, null])))).toEqual([food(1), food(2)]);
  const optional = placesOf(filled([1], { min: 0 }), swapped([0, null]));
  expect(foods(optional)?.filter((id) => id !== null)).toEqual([]);
  expect(partsToSend(optional)).toEqual([{ part_id: uuid(2), food_ids: [] }]);
});

test("a part of 1 to 2 can be left with 1, and no fewer", () => {
  const canLeaveOut = (bowl: ReturnType<typeof placesOf>) => bowl[0]?.places.map((place) => place.canLeaveOut);
  const two = filled([1, 2], { min: 1 });
  expect(canLeaveOut(placesOf(two, new Map()))).toEqual([true, true]);
  const one = placesOf(two, swapped([0, null]));
  expect(foods(one)).toEqual([null, food(2)]);
  expect(canLeaveOut(one)).toEqual([true, false]);
  expect(partsToSend(one)).toEqual([{ part_id: uuid(2), food_ids: [food(2)] }]);
  // Both left out: the second stays.
  expect(foods(placesOf(two, swapped([0, null], [1, null])))).toEqual([null, food(2)]);
  // Only one was in the house: the other place stays empty until a food is chosen for it.
  const short = filled([1], { min: 1 });
  expect(foods(placesOf(short, new Map()))).toEqual([food(1), null]);
  expect(canLeaveOut(placesOf(short, new Map()))).toEqual([false, true]);
  expect(foods(placesOf(short, swapped([0, null])))).toEqual([food(1), null]);
  expect(foods(placesOf(short, swapped([1, 3], [0, null])))).toEqual([null, food(3)]);
});

test("a swap for a food that may no longer be used is dropped", () => {
  expect(foods(placesOf(filled([1, 2]), swapped([0, 9])))).toEqual([food(1), food(2)]);
});
