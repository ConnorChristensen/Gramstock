// A category's minimum in stock (B9, B9a) and what is below it (G3).
import { expect, test } from "bun:test";
import { PackageId, newId } from "@gramstock/shared/ids";
import { makeCategory, makeProduct, newFixture, refusal } from "./support.ts";

test("a category is below its minimum until what is inside reaches it, each product counted once", async () => {
  const fixture = newFixture();
  const { stock, home } = fixture;
  const dark = makeCategory(fixture, "Test Dark chocolate");
  const baking = makeCategory(fixture, "Test Baking", [dark]);
  const bar = await makeProduct(fixture, "Test Bar", { size: 100, parents: [dark, baking] });
  const saved = await stock.setKeepStocked(home, { food_id: dark, min_amount: 200, expected_updated_at: null });
  expect(Number(saved.min_amount)).toBe(200_000);
  await stock.addPackages(home, { ids: [newId(PackageId)], product_id: bar, date: "2027-01-01" });
  // In the category twice over (directly, and through a sub-category), the 100 g counts once.
  expect((await stock.belowMinimum(home)).map((row) => [row.food_id, Number(row.amount), Number(row.min_amount)])).toEqual([[dark, 100_000, 200_000]]);
  await stock.addPackages(home, { ids: [newId(PackageId)], product_id: bar, date: "2027-01-01" });
  expect(await stock.belowMinimum(home)).toEqual([]);
});

test("a minimum is saved against what was read, taken away with null, and repeats change nothing", async () => {
  const fixture = newFixture();
  const { stock, home } = fixture;
  const milk = makeCategory(fixture, "Test Milk");
  const first = await stock.setKeepStocked(home, { food_id: milk, min_amount: 1000, expected_updated_at: null });
  expect(await stock.setKeepStocked(home, { food_id: milk, min_amount: 1000, expected_updated_at: null })).toEqual(first);
  expect(await refusal(() => stock.setKeepStocked(home, { food_id: milk, min_amount: 500, expected_updated_at: null }))).toEqual({ code: "keep_stocked_changed_since_read", food_id: milk, current_updated_at: first.updated_at });
  expect(await stock.setKeepStocked(home, { food_id: milk, min_amount: null, expected_updated_at: first.updated_at })).toEqual({ food_id: milk, min_amount: null, updated_at: null });
  expect(await stock.keepStocked(home, { food_id: milk })).toEqual({ food_id: milk, min_amount: null, updated_at: null });
  expect(await stock.belowMinimum(home)).toEqual([]);
});

test("a product has no minimum, and a food that is never stocked can't be kept stocked (B9a)", async () => {
  const fixture = newFixture();
  const { stock, home } = fixture;
  const product = await makeProduct(fixture, "Test Water bottle", { size: 100 });
  expect(await refusal(() => stock.setKeepStocked(home, { food_id: product, min_amount: 1, expected_updated_at: null }))).toEqual({ code: "not_a_category", food_id: product });

  const water = makeCategory(fixture, "Test Tap water");
  await stock.setNotStocked(home, { food_id: water, not_stocked: true });
  expect(await refusal(() => stock.setKeepStocked(home, { food_id: water, min_amount: 1, expected_updated_at: null }))).toEqual({ code: "food_not_stocked", food_id: water });

  const ice = makeCategory(fixture, "Test Ice");
  await stock.setKeepStocked(home, { food_id: ice, min_amount: 1, expected_updated_at: null });
  expect(await refusal(() => stock.setNotStocked(home, { food_id: ice, not_stocked: true }))).toEqual({ code: "food_kept_stocked", food_id: ice });
});
