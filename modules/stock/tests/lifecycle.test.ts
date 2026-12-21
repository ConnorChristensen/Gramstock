// A package's whole life, checked against the contract's schemas and the rules every stored package
// follows: every row stock returns parses with its schema, a frozen package has a frozen_at and no
// thawed_at, a package is removed exactly when it has a removed_as, and every change left one movement.
import { expect, test } from "bun:test";
import { MovementRecord, PackageRecord } from "@gramstock/stock-contract/records";
import { MovementId, newId, PackageId } from "@gramstock/shared/ids";
import { day, makeProduct, newFixture, setShelfLife } from "./support.ts";

test("every package and movement stock returns is valid, and the rules between fields hold through a package's whole life", async () => {
  const fixture = newFixture();
  const sauce = await makeProduct(fixture, "Test Sauce 400 g", { size: 400 });
  await setShelfLife(fixture, sauce, { date_type: "best_before", opened_days: 5, frozen_days: 100, thawed_days: 2 });
  const id = newId(PackageId);
  const step = () => ({ movement_id: newId(MovementId), package_id: id });

  const states = [
    (await fixture.stock.addPackages(fixture.home, { ids: [id], product_id: sauce, date: day("2026-09-01") }))[0],
    await fixture.stock.openPackage(fixture.home, step()),
    await fixture.stock.freezePackage(fixture.home, step()),
    await fixture.stock.thawPackage(fixture.home, step()),
    await fixture.stock.freezePackage(fixture.home, step()),
    await fixture.stock.removePackage(fixture.home, { ...step(), removed_as: "binned" }),
  ];

  for (const state of states) {
    const row = PackageRecord.parse(state);
    expect(row.frozen && row.frozen_at === null).toBe(false);
    expect(row.frozen && row.thawed_at !== null).toBe(false);
    expect(row.removed_at === null).toBe(row.removed_as === null);
    expect(row.remaining <= row.size).toBe(true);
  }
  // Each change moves the version forward, even within one millisecond (ERD rule 6.13).
  for (const [index, state] of states.entries()) {
    const before = states[index - 1];
    if (before !== undefined && state !== undefined) {
      expect(state.updated_at > before.updated_at).toBe(true);
    }
  }

  const log = (await fixture.stock.listMovements(fixture.home, { package_id: id })).map((movement) => MovementRecord.parse(movement));
  expect(log.map((movement) => movement.kind)).toEqual(["add", "open", "freeze", "thaw", "freeze", "remove"]);
  expect(new Set(log.map((movement) => movement.id)).size).toBe(6);
  expect(log.every((movement) => movement.household_id === fixture.home.household && movement.person_id === fixture.home.person)).toBe(true);
});
