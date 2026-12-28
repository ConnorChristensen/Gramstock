// Tests of stock following the catalog: a corrected package size reaches the sealed packages of the old one (D18).
import { expect, test } from "bun:test";
import { MovementId, newId, PackageId } from "@gramstock/shared/ids";
import type { FoodId } from "@gramstock/shared/ids";
import { day, makeProduct, newFixture } from "./support.ts";
import type { Fixture } from "./support.ts";

async function stocked(fixture: Fixture, product: FoodId): Promise<PackageId> {
  const id = newId(PackageId);
  await fixture.stock.addPackages(fixture.home, { ids: [id], product_id: product, amount: null, date: day("2026-09-01") });
  return id;
}

async function packagesOf(fixture: Fixture, product: FoodId) {
  const rows = await fixture.stock.listPackages(fixture.home, { product_id: product });
  return new Map(rows.map((row) => [row.id, row]));
}

test("D18: sealed packages of the old size take the corrected one; opened ones keep what was in them", async () => {
  const fixture = newFixture();
  const chocolate = await makeProduct(fixture, "Test Chocolate", { size: 30 });
  const sealed = await stocked(fixture, chocolate);
  const opened = await stocked(fixture, chocolate);
  await fixture.stock.openPackage(fixture.home, { movement_id: newId(MovementId), package_id: opened });
  fixture.catalog.setPackageSize(fixture.home, chocolate, 300);
  await fixture.stock.followCatalog(fixture.home);

  const after = await packagesOf(fixture, chocolate);
  expect(after.get(sealed)).toMatchObject({ size: 300_000, remaining: 300_000, opened_at: null });
  expect(after.get(opened)).toMatchObject({ size: 30_000, remaining: 30_000 });
  const log = await fixture.stock.listMovements(fixture.home, { package_id: sealed });
  expect(log.find((entry) => entry.kind === "set_size")).toMatchObject({ amount: 30_000, person_id: null });

  // Handled once, and still something that can be taken back (D16).
  await fixture.stock.followCatalog(fixture.home);
  expect(await fixture.stock.listMovements(fixture.home, { package_id: sealed })).toEqual(log);
  expect((await fixture.stock.undoAdd(fixture.home, { movement_id: newId(MovementId), package_id: sealed })).removed_at).not.toBeNull();
});

test("D18: several corrections handled at once end at the latest size", async () => {
  const fixture = newFixture();
  const chocolate = await makeProduct(fixture, "Test Chocolate", { size: 30 });
  const sealed = await stocked(fixture, chocolate);
  fixture.catalog.setPackageSize(fixture.home, chocolate, 3000);
  fixture.catalog.setPackageSize(fixture.home, chocolate, 300);
  await fixture.stock.followCatalog(fixture.home);
  expect((await packagesOf(fixture, chocolate)).get(sealed)).toMatchObject({ size: 300_000, remaining: 300_000 });
});
