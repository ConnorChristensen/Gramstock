// K6: the categories with no other category inside them.
import { expect, test } from "bun:test";
import { contextFor, makeCategory, makeProduct, newFixture, refusal } from "./support.ts";

test("K6: only categories without a category inside, by name, without special and deleted ones", async () => {
  const fixture = newFixture();
  await fixture.catalog.setUp({ locale: "en-US" });
  const flour = await makeCategory(fixture, "Test Flour");
  const rye = await makeCategory(fixture, "Test Rye", [flour]);
  const herbs = await makeCategory(fixture, "Test Herbs");
  await makeProduct(fixture, "Test Basil", [herbs]);
  const spices = await makeCategory(fixture, "Test Spices");
  const gone = await makeCategory(fixture, "Test Gone", [spices]);
  await fixture.catalog.archiveFood(fixture.home, { id: gone });
  await makeProduct(fixture, "Test Loose");

  expect(await fixture.catalog.listLowestCategories(fixture.home)).toEqual([
    { id: herbs, name: "Test Herbs" },
    { id: rye, name: "Test Rye" },
    { id: spices, name: "Test Spices" },
  ]);
  expect(await refusal(() => fixture.catalog.listLowestCategories(contextFor([])))).toEqual({ code: "permission_denied", permission: "catalog:read" });
});
