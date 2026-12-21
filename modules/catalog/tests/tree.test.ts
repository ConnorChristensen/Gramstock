// Tests of membership and browsing (B2, B10): several parents, any depth, loops refused (including a
// three-step loop), ancestors with their distances, and the tree from any category.
import { expect, test } from "bun:test";
import { FoodId, newId } from "@gramstock/shared/ids";
import { idsOf, makeCategory, makeProduct, namesOf, newFixture, refusal } from "./support.ts";

test("B2: a food can belong to several categories, and a category to categories, to any depth", async () => {
  const fixture = newFixture();
  const food = await makeCategory(fixture, "Test Food");
  const sweets = await makeCategory(fixture, "Test Sweets", [food]);
  const chocolate = await makeCategory(fixture, "Test Chocolate", [sweets]);
  const snacks = await makeCategory(fixture, "Test Snacks", [food]);
  const bar = await makeProduct(fixture, "Test Bar", [chocolate, snacks]);

  expect(namesOf(await fixture.catalog.parents(fixture.home, { id: bar }))).toEqual(["Test Chocolate", "Test Snacks"]);
  const nearestFirst = (a: { category: string; distance: number }, b: { category: string; distance: number }): number =>
    a.distance - b.distance || (a.category < b.category ? -1 : 1);
  expect(await fixture.catalog.ancestors(fixture.home, { id: bar })).toEqual(
    [
      { category: chocolate, distance: 1 },
      { category: snacks, distance: 1 },
      { category: sweets, distance: 2 },
      { category: food, distance: 2 },
    ].sort(nearestFirst),
  );
});

test("B2: a category can't be put inside itself", async () => {
  const fixture = newFixture();
  const pasta = await makeCategory(fixture, "Test Pasta");
  expect(await refusal(() => fixture.catalog.addMembership(fixture.home, { category_id: pasta, member_id: pasta }))).toEqual({
    code: "membership_loop",
    category_id: pasta,
    member_id: pasta,
  });
});

test("B2: a category can't be put inside one of its own members", async () => {
  const fixture = newFixture();
  const food = await makeCategory(fixture, "Test Food");
  const pasta = await makeCategory(fixture, "Test Pasta", [food]);
  expect(await refusal(() => fixture.catalog.addMembership(fixture.home, { category_id: pasta, member_id: food }))).toEqual({
    code: "membership_loop",
    category_id: pasta,
    member_id: food,
  });
});

test("B2: a loop of three steps is refused, and nothing is stored", async () => {
  const fixture = newFixture();
  const a = await makeCategory(fixture, "Test A");
  const b = await makeCategory(fixture, "Test B", [a]);
  const c = await makeCategory(fixture, "Test C", [b]);
  // a contains b, b contains c: putting a inside c closes the loop a → b → c → a.
  expect(await refusal(() => fixture.catalog.addMembership(fixture.home, { category_id: c, member_id: a }))).toEqual({
    code: "membership_loop",
    category_id: c,
    member_id: a,
  });
  expect(await fixture.catalog.ancestors(fixture.home, { id: a })).toEqual([]);
  expect(await fixture.catalog.browse(fixture.home, { category_id: c })).toEqual([]);
});

test("B2: a diamond is not a loop: one food in two categories that share a parent", async () => {
  const fixture = newFixture();
  const top = await makeCategory(fixture, "Test Top");
  const left = await makeCategory(fixture, "Test Left", [top]);
  const right = await makeCategory(fixture, "Test Right", [top]);
  const bottom = await makeProduct(fixture, "Test Bottom", [left, right]);
  // The shared parent appears once, at its shortest distance.
  expect(await fixture.catalog.ancestors(fixture.home, { id: bottom })).toEqual([
    ...[left, right].sort().map((category) => ({ category, distance: 1 })),
    { category: top, distance: 2 },
  ]);
});

test("a category reached by a short and a long path is listed once, at the short distance", async () => {
  const fixture = newFixture();
  const top = await makeCategory(fixture, "Test Top");
  const middle = await makeCategory(fixture, "Test Middle", [top]);
  const bottom = await makeProduct(fixture, "Test Bottom", [middle, top]);
  expect(await fixture.catalog.ancestors(fixture.home, { id: bottom })).toEqual([
    ...[middle, top].sort().map((category) => ({ category, distance: 1 })),
  ]);
});

test("adding a membership twice changes nothing; removing one that isn't there is fine", async () => {
  const fixture = newFixture();
  const pasta = await makeCategory(fixture, "Test Pasta");
  const penne = await makeProduct(fixture, "Test Penne");
  const first = await fixture.catalog.addMembership(fixture.home, { category_id: pasta, member_id: penne });
  fixture.advance(5000);
  expect(await fixture.catalog.addMembership(fixture.home, { category_id: pasta, member_id: penne })).toEqual(first);
  await fixture.catalog.removeMembership(fixture.home, { category_id: pasta, member_id: penne });
  await fixture.catalog.removeMembership(fixture.home, { category_id: pasta, member_id: penne });
  expect(await fixture.catalog.parents(fixture.home, { id: penne })).toEqual([]);
});

test("a product can't be a category's parent, and both ends must exist", async () => {
  const fixture = newFixture();
  const rice = await makeProduct(fixture, "Test Rice");
  const pasta = await makeCategory(fixture, "Test Pasta");
  expect(await refusal(() => fixture.catalog.addMembership(fixture.home, { category_id: rice, member_id: pasta }))).toEqual({
    code: "not_a_category",
    food_id: rice,
  });
  const missing = newId(FoodId);
  expect(await refusal(() => fixture.catalog.addMembership(fixture.home, { category_id: pasta, member_id: missing }))).toEqual({
    code: "food_not_found",
    food_id: missing,
  });
});

test("B2: a membership can't cross households", async () => {
  const fixture = newFixture();
  const pasta = await makeCategory(fixture, "Test Pasta");
  const theirs = newId(FoodId);
  await fixture.catalog.createFood(fixture.other, { kind: "product", id: theirs, name: "Test Theirs", measure: "g" });
  expect(await refusal(() => fixture.catalog.addMembership(fixture.home, { category_id: pasta, member_id: theirs }))).toEqual({
    code: "food_not_found",
    food_id: theirs,
  });
});

test("B10: browse lists the top level, then what is inside a chosen category, by name", async () => {
  const fixture = newFixture();
  const pasta = await makeCategory(fixture, "Test Pasta");
  const sauce = await makeCategory(fixture, "test sauce");
  await makeProduct(fixture, "Test Penne", [pasta]);
  await makeProduct(fixture, "Test Éclair", [pasta]);
  await makeCategory(fixture, "Test Long Pasta", [pasta]);
  await makeProduct(fixture, "Test Zebra Loose");

  expect(namesOf(await fixture.catalog.browse(fixture.home, { category_id: null }))).toEqual(["Test Pasta", "test sauce", "Test Zebra Loose"]);
  expect(namesOf(await fixture.catalog.browse(fixture.home, { category_id: pasta }))).toEqual(["Test Éclair", "Test Long Pasta", "Test Penne"]);
  expect(await fixture.catalog.browse(fixture.home, { category_id: sauce })).toEqual([]);
});

test("B10: browsing a product is refused", async () => {
  const fixture = newFixture();
  const rice = await makeProduct(fixture, "Test Rice");
  expect(await refusal(() => fixture.catalog.browse(fixture.home, { category_id: rice }))).toEqual({ code: "not_a_category", food_id: rice });
});

test("B10: a food in several categories shows in each, and is not on the top level", async () => {
  const fixture = newFixture();
  const a = await makeCategory(fixture, "Test A");
  const b = await makeCategory(fixture, "Test B");
  const food = await makeProduct(fixture, "Test Food", [a, b]);
  expect(idsOf(await fixture.catalog.browse(fixture.home, { category_id: a }))).toEqual([food]);
  expect(idsOf(await fixture.catalog.browse(fixture.home, { category_id: b }))).toEqual([food]);
  expect(namesOf(await fixture.catalog.browse(fixture.home, { category_id: null }))).toEqual(["Test A", "Test B"]);
});

test("B10: what was in an archived category moves to the top level; settings above it still count for ancestors", async () => {
  const fixture = newFixture();
  const top = await makeCategory(fixture, "Test Top");
  const middle = await makeCategory(fixture, "Test Middle", [top]);
  const food = await makeProduct(fixture, "Test Food", [middle]);
  await fixture.catalog.archiveFood(fixture.home, { id: middle });

  expect(namesOf(await fixture.catalog.browse(fixture.home, { category_id: null }))).toEqual(["Test Food", "Test Top"]);
  expect(await fixture.catalog.parents(fixture.home, { id: food })).toEqual([]);
  expect(await fixture.catalog.ancestors(fixture.home, { id: food })).toEqual([
    { category: middle, distance: 1 },
    { category: top, distance: 2 },
  ]);
});

test("ancestors of a missing food is not found", async () => {
  const fixture = newFixture();
  const missing = newId(FoodId);
  expect(await refusal(() => fixture.catalog.ancestors(fixture.home, { id: missing }))).toEqual({ code: "food_not_found", food_id: missing });
});

test("B2, D4: descendants lists every food inside at any depth, each once, even through two sub-categories", async () => {
  const fixture = newFixture();
  const chocolate = await makeCategory(fixture, "Test Chocolate");
  const dark = await makeCategory(fixture, "Test Dark", [chocolate]);
  const bars = await makeCategory(fixture, "Test Bars", [chocolate]);
  const both = await makeProduct(fixture, "Test Dark Bar", [dark, bars]);
  const deep = await makeProduct(fixture, "Test Deep Bar", [dark]);
  await makeProduct(fixture, "Test Elsewhere");

  const inside = await fixture.catalog.descendants(fixture.home, { id: chocolate });
  expect(idsOf(inside).toSorted()).toEqual([dark, bars, both, deep].toSorted());
  expect(namesOf(inside)).toEqual(["Test Bars", "Test Dark", "Test Dark Bar", "Test Deep Bar"]);
});

test("B2: descendants includes archived foods and walks through archived categories", async () => {
  const fixture = newFixture();
  const top = await makeCategory(fixture, "Test Top");
  const middle = await makeCategory(fixture, "Test Middle", [top]);
  const food = await makeProduct(fixture, "Test Food", [middle]);
  await fixture.catalog.archiveFood(fixture.home, { id: food });
  await fixture.catalog.archiveFood(fixture.home, { id: middle });

  const inside = await fixture.catalog.descendants(fixture.home, { id: top });
  expect(idsOf(inside).toSorted()).toEqual([middle, food].toSorted());
  expect(inside.every((view) => view.food.archived_at !== null)).toBe(true);
});

test("descendants of an empty category is empty; of a product or a missing food it is refused; other households see nothing", async () => {
  const fixture = newFixture();
  const empty = await makeCategory(fixture, "Test Empty");
  const rice = await makeProduct(fixture, "Test Rice");
  expect(await fixture.catalog.descendants(fixture.home, { id: empty })).toEqual([]);
  expect(await refusal(() => fixture.catalog.descendants(fixture.home, { id: rice }))).toEqual({ code: "not_a_category", food_id: rice });
  expect(await refusal(() => fixture.catalog.descendants(fixture.other, { id: empty }))).toEqual({ code: "food_not_found", food_id: empty });
  const missing = newId(FoodId);
  expect(await refusal(() => fixture.catalog.descendants(fixture.home, { id: missing }))).toEqual({ code: "food_not_found", food_id: missing });
});
