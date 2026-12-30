// K7: the categories AI is told of.
import { expect, test } from "bun:test";
import { contextFor, makeCategory, makeProduct, newFixture, refusal } from "./support.ts";

test("K7: every category by name with its measure, without special and deleted ones and products", async () => {
  const fixture = newFixture();
  await fixture.catalog.setUp({ locale: "en-US" });
  const flour = await makeCategory(fixture, "Test Flour");
  const rye = await makeCategory(fixture, "Test Rye", [flour]);
  const gone = await makeCategory(fixture, "Test Gone");
  await fixture.catalog.archiveFood(fixture.home, { id: gone });
  await makeProduct(fixture, "Test Loose");

  expect(await fixture.catalog.listCategories(fixture.home)).toEqual([
    { id: flour, name: "Test Flour", measure: "g" },
    { id: rye, name: "Test Rye", measure: "g" },
  ]);
  expect(await refusal(() => fixture.catalog.listCategories(contextFor([])))).toEqual({ code: "permission_denied", permission: "catalog:read" });
});
