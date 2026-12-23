// D16: what was scanned in during the last hour, and taking a wrong scan back.
import { expect, test } from "bun:test";
import { MovementId, newId, PackageId, UnknownScanId } from "@gramstock/shared/ids";
import { day, HOUR, makeProduct, newFixture, refusal } from "./support.ts";
import type { Fixture } from "./support.ts";
import type { FoodId } from "@gramstock/shared/ids";

const CODE = "4000000000001";
const UNKNOWN = "4009999999999";

async function scanIn(fixture: Fixture, code = CODE): Promise<PackageId> {
  const id = newId(PackageId);
  await fixture.stock.scanIn(fixture.home, { barcode: code, ids: [id], date: day("2026-09-01") });
  return id;
}

async function milk(fixture: Fixture): Promise<FoodId> {
  const food = await makeProduct(fixture, "Test Milk", { size: 1000, measure: "ml" });
  fixture.catalog.addBarcode(fixture.home, CODE, food);
  return food;
}

const lines = async (fixture: Fixture) =>
  (await fixture.stock.recentScans(fixture.home)).items.map((item) => (item.kind === "package" ? item.package.id : item.barcode));

test("D16: lists scanned packages and unknown barcodes of the last hour, newest first", async () => {
  const fixture = newFixture();
  const food = await milk(fixture);
  const old = await scanIn(fixture);
  fixture.advance(HOUR / 2);
  const first = await scanIn(fixture);
  fixture.advance(1000);
  await fixture.stock.recordUnknownScan(fixture.home, { id: newId(UnknownScanId), barcode: UNKNOWN });
  fixture.advance(1000);
  const second = await scanIn(fixture);
  // Added by hand, so not a scan.
  await fixture.stock.addPackages(fixture.home, { ids: [newId(PackageId)], product_id: food, date: day("2026-09-01") });
  expect(await lines(fixture)).toEqual([second, UNKNOWN, first, old]);
  fixture.advance(HOUR / 2);
  expect(await lines(fixture)).toEqual([second, UNKNOWN, first]);
  const [line] = (await fixture.stock.recentScans(fixture.home)).items;
  expect(line).toMatchObject({ kind: "package", date_type: "best_before", can_undo: true });
});

test("D16: an unknown barcode shows once, and leaves the list once a product has it", async () => {
  const fixture = newFixture();
  const id = newId(UnknownScanId);
  await fixture.stock.recordUnknownScan(fixture.home, { id, barcode: UNKNOWN });
  await fixture.stock.recordUnknownScan(fixture.home, { id, barcode: UNKNOWN });
  await fixture.stock.recordUnknownScan(fixture.home, { id: newId(UnknownScanId), barcode: UNKNOWN });
  expect(await lines(fixture)).toEqual([UNKNOWN]);
  expect(await refusal(() => fixture.stock.recordUnknownScan(fixture.home, { id, barcode: CODE }))).toEqual({ code: "unknown_scan_id_in_use", id });
  const food = await makeProduct(fixture, "Test Oats");
  fixture.catalog.addBarcode(fixture.home, UNKNOWN, food);
  expect(await lines(fixture)).toEqual([]);
});

test("D16: undo takes a package back as neither used up nor binned, and repeating it changes nothing", async () => {
  const fixture = newFixture();
  await milk(fixture);
  const id = await scanIn(fixture);
  const movement_id = newId(MovementId);
  const undone = await fixture.stock.undoAdd(fixture.home, { movement_id, package_id: id });
  expect(undone.removed_at).not.toBeNull();
  expect(undone.removed_as).toBeNull();
  expect(await fixture.stock.undoAdd(fixture.home, { movement_id, package_id: id })).toEqual(undone);
  expect(await lines(fixture)).toEqual([]);
  const movements = await fixture.stock.listMovements(fixture.home, { package_id: id });
  expect(movements.map((movement) => movement.kind)).toEqual(["add", "undo"]);
  expect(movements[1]?.reverses_id).toBe(movements[0]?.id ?? null);
  expect(await refusal(() => fixture.stock.undoAdd(fixture.home, { movement_id: newId(MovementId), package_id: id }))).toEqual({ code: "package_removed", package_id: id });
});

test("D16: a package opened or scanned out since stays listed and can't be undone", async () => {
  const fixture = newFixture();
  const food = await milk(fixture);
  const opened = await scanIn(fixture);
  await fixture.stock.openPackage(fixture.home, { movement_id: newId(MovementId), package_id: opened });
  expect(await refusal(() => fixture.stock.undoAdd(fixture.home, { movement_id: newId(MovementId), package_id: opened }))).toEqual({ code: "package_changed_since_added", package_id: opened });
  await fixture.stock.scanOut(fixture.home, { movement_id: newId(MovementId), product_id: food, removed_as: "used_up" });
  const [line] = (await fixture.stock.recentScans(fixture.home)).items;
  expect(line).toMatchObject({ kind: "package", can_undo: false });
});
