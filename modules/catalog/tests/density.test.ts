// Density (B8) and how it flows down from categories (B6).
import { expect, test } from "bun:test";
import { FoodId, newId } from "@gramstock/shared/ids";
import { makeCategory, makeProduct, newFixture, refusal } from "./support.ts";
import type { Fixture } from "./support.ts";

async function setDensity(fixture: Fixture, id: FoodId, density: number | null) {
  const { food } = await fixture.catalog.getFood(fixture.home, { id });
  fixture.advance(1);
  return fixture.catalog.updateFood(fixture.home, { id, expected_updated_at: food.updated_at, density });
}

const densityOf = async (fixture: Fixture, id: FoodId) => (await fixture.catalog.densities(fixture.home, { ids: [id] }))[0];

test("B6, B8: a category's density applies to what is inside it, and a food's own wins", async () => {
  const fixture = newFixture();
  const oils = await makeCategory(fixture, "Test Oils");
  const oil = await makeProduct(fixture, "Test Oil", [oils]);
  expect(await densityOf(fixture, oil)).toMatchObject({ kind: "unset", food_id: oil, density: 1000 });

  const saved = await setDensity(fixture, oils, 0.9);
  expect(saved.food).toMatchObject({ density_g_per_ml: 900, density_source: "manual" });
  expect(await densityOf(fixture, oil)).toMatchObject({ kind: "inherited", density: 900, from: oils });

  await setDensity(fixture, oil, 0.8);
  expect(await densityOf(fixture, oil)).toMatchObject({ kind: "own", density: 800 });

  expect((await setDensity(fixture, oil, null)).food).toMatchObject({ density_g_per_ml: null, density_source: null });
});

test("B6, B8a: categories that disagree on density are named, and the default applies", async () => {
  const fixture = newFixture();
  const oils = await makeCategory(fixture, "Test Oils");
  const sauces = await makeCategory(fixture, "Test Sauces");
  const oil = await makeProduct(fixture, "Test Oil", [oils, sauces]);
  await setDensity(fixture, oils, 0.9);
  await setDensity(fixture, sauces, 1.1);
  const found = await densityOf(fixture, oil);
  expect(found).toMatchObject({ kind: "conflict", density: 1000 });
  expect(found?.kind === "conflict" ? found.candidates.map((candidate) => Number(candidate.density)).sort((a, b) => a - b) : []).toEqual([900, 1100]);
});

test("B18: a deleted category gives no density, and what is above it still reaches through", async () => {
  const fixture = newFixture();
  const liquids = await makeCategory(fixture, "Test Liquids");
  const oils = await makeCategory(fixture, "Test Oils", [liquids]);
  const oil = await makeProduct(fixture, "Test Oil", [oils]);
  await setDensity(fixture, oils, 0.9);
  await fixture.catalog.archiveFood(fixture.home, { id: oils });
  expect(await densityOf(fixture, oil)).toMatchObject({ kind: "unset", food_id: oil, density: 1000 });
  await setDensity(fixture, liquids, 1.1);
  expect(await densityOf(fixture, oil)).toMatchObject({ kind: "inherited", density: 1100, from: liquids });
});

test("B8: a density is above 0, has at most 3 decimals and is not absurd", async () => {
  const fixture = newFixture();
  const make = (density: number) => refusal(() => fixture.catalog.createFood(fixture.home, { kind: "category", id: newId(FoodId), name: "Test", measure: "g", density }));
  expect(await make(0)).toMatchObject({ code: "invalid_input", field: "density" });
  expect(await make(-1)).toMatchObject({ code: "invalid_amount", reason: "negative_amount" });
  expect(await make(0.9001)).toMatchObject({ code: "invalid_amount", reason: "too_many_decimals" });
  expect(await make(900)).toMatchObject({ code: "invalid_amount", reason: "amount_too_large" });
});
