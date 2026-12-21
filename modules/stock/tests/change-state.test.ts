// Tests of opening, freezing and thawing a package (D5, D6): the new date, what each state needs to be
// allowed, the movements, and repeat-safety with the caller's movement ID.
import { expect, test } from "bun:test";
import { MovementId, newId, PackageId } from "@gramstock/shared/ids";
import type { FoodId } from "@gramstock/shared/ids";
import { DAY, day, makeCategory, makeProduct, newFixture, refusal, setShelfLife } from "./support.ts";
import type { Fixture } from "./support.ts";

/** Adds one package with a typed date and returns its ID. */
async function stocked(fixture: Fixture, product: FoodId, date: string | null): Promise<PackageId> {
  const id = newId(PackageId);
  await fixture.stock.addPackages(fixture.home, { ids: [id], product_id: product, date: date === null ? null : day(date) });
  return id;
}

const act = () => ({ movement_id: newId(MovementId) });

test("D5, journey 7: opening a package moves its date to the earlier of its date and today + the opened shelf life", async () => {
  const fixture = newFixture();
  const pesto = await makeProduct(fixture, "Test Pesto 190 g", { size: 190 });
  await setShelfLife(fixture, pesto, { date_type: "best_before", sealed_days: 365, opened_days: 5 });
  const far = await stocked(fixture, pesto, "2026-09-01");
  const near = await stocked(fixture, pesto, "2026-03-03");

  const farOpened = await fixture.stock.openPackage(fixture.home, { ...act(), package_id: far });
  expect(farOpened).toMatchObject({ opened_at: "2026-03-01T10:00:00.000Z", date: "2026-03-06", date_origin: "default" });

  // A date already earlier than today + 5 days stays: opening never makes it later, and it stays the printed one.
  const nearOpened = await fixture.stock.openPackage(fixture.home, { ...act(), package_id: near });
  expect(nearOpened).toMatchObject({ opened_at: "2026-03-01T10:00:00.000Z", date: "2026-03-03", date_origin: "printed" });
});

test("D5: opening is logged with the date the package had", async () => {
  const fixture = newFixture();
  const pesto = await makeProduct(fixture, "Test Pesto");
  await setShelfLife(fixture, pesto, { opened_days: 5 });
  const id = await stocked(fixture, pesto, "2026-09-01");
  fixture.advance(DAY);
  const movement = act();
  await fixture.stock.openPackage(fixture.home, { ...movement, package_id: id });
  const log = await fixture.stock.listMovements(fixture.home, { package_id: id });
  expect(log.map((entry) => entry.kind)).toEqual(["add", "open"]);
  expect(log[1]).toMatchObject({ id: movement.movement_id, previous_date: "2026-09-01", person_id: fixture.home.person, occurred_at: "2026-03-02T10:00:00.000Z" });
});

test("D5: with no opened shelf life the date stays, and a package with no date keeps none", async () => {
  const fixture = newFixture();
  const jam = await makeProduct(fixture, "Test Jam");
  const salt = await makeProduct(fixture, "Test Salt");
  await setShelfLife(fixture, salt, { date_type: "none", opened_days: 5 });
  const jamId = await stocked(fixture, jam, "2026-09-01");
  const saltId = await stocked(fixture, salt, null);
  expect(await fixture.stock.openPackage(fixture.home, { ...act(), package_id: jamId })).toMatchObject({ date: "2026-09-01", date_origin: "printed" });
  expect(await fixture.stock.openPackage(fixture.home, { ...act(), package_id: saltId })).toMatchObject({ date: null });
});

test("D5, B6: the opened shelf life is inherited from a category", async () => {
  const fixture = newFixture();
  const sauces = makeCategory(fixture, "Test Sauces");
  const pesto = await makeProduct(fixture, "Test Pesto", { parents: [sauces] });
  await setShelfLife(fixture, sauces, { opened_days: 7 });
  const id = await stocked(fixture, pesto, "2026-09-01");
  expect<string | null>((await fixture.stock.openPackage(fixture.home, { ...act(), package_id: id })).date).toBe("2026-03-08");
});

test("D5: an open package can't be opened again", async () => {
  const fixture = newFixture();
  const pesto = await makeProduct(fixture, "Test Pesto");
  const id = await stocked(fixture, pesto, "2026-09-01");
  await fixture.stock.openPackage(fixture.home, { ...act(), package_id: id });
  expect(await refusal(() => fixture.stock.openPackage(fixture.home, { ...act(), package_id: id }))).toEqual({ code: "package_already_open", package_id: id });
});

test("D5: a frozen package can be opened (frozen fruit for a smoothie); it stays frozen and keeps its frozen date", async () => {
  const fixture = newFixture();
  const fruit = await makeProduct(fixture, "Test Frozen Fruit");
  await setShelfLife(fixture, fruit, { date_type: "best_before", opened_days: 3, frozen_days: 300 });
  const id = await stocked(fixture, fruit, "2026-12-01");
  await fixture.stock.freezePackage(fixture.home, { ...act(), package_id: id });
  const opened = await fixture.stock.openPackage(fixture.home, { ...act(), package_id: id });
  expect(opened).toMatchObject({ frozen: true, opened_at: "2026-03-01T10:00:00.000Z", date: "2026-12-26", date_origin: "default" });
});

test("D6: freezing sets the date from the frozen shelf life and thawing from the after-thawing one", async () => {
  const fixture = newFixture();
  const chicken = await makeProduct(fixture, "Test Chicken");
  await setShelfLife(fixture, chicken, { date_type: "use_by", frozen_days: 180, thawed_days: 2 });
  const id = await stocked(fixture, chicken, "2026-03-03");

  const frozen = await fixture.stock.freezePackage(fixture.home, { ...act(), package_id: id });
  expect(frozen).toMatchObject({ frozen: true, frozen_at: "2026-03-01T10:00:00.000Z", thawed_at: null, date: "2026-08-28", date_origin: "default" });

  fixture.advance(30 * DAY);
  const thawed = await fixture.stock.thawPackage(fixture.home, { ...act(), package_id: id });
  expect(thawed).toMatchObject({ frozen: false, frozen_at: "2026-03-01T10:00:00.000Z", thawed_at: "2026-03-31T10:00:00.000Z", date: "2026-04-02", date_origin: "default" });

  const log = await fixture.stock.listMovements(fixture.home, { package_id: id });
  expect<(string | null)[][]>(log.map((entry) => [entry.kind, entry.previous_date])).toEqual([
    ["add", null],
    ["freeze", "2026-03-03"],
    ["thaw", "2026-08-28"],
  ]);
});

test("D6: freezing again forgets the earlier thaw; a package with no date or no setting keeps its date", async () => {
  const fixture = newFixture();
  const bread = await makeProduct(fixture, "Test Bread");
  const salt = await makeProduct(fixture, "Test Salt");
  await setShelfLife(fixture, bread, { frozen_days: 90, thawed_days: 1 });
  await setShelfLife(fixture, salt, { date_type: "none", frozen_days: 90 });
  const id = await stocked(fixture, bread, "2026-03-03");
  await fixture.stock.freezePackage(fixture.home, { ...act(), package_id: id });
  await fixture.stock.thawPackage(fixture.home, { ...act(), package_id: id });
  const again = await fixture.stock.freezePackage(fixture.home, { ...act(), package_id: id });
  expect(again).toMatchObject({ frozen: true, thawed_at: null });

  const saltId = await stocked(fixture, salt, null);
  expect(await fixture.stock.freezePackage(fixture.home, { ...act(), package_id: saltId })).toMatchObject({ frozen: true, date: null });

  const rice = await makeProduct(fixture, "Test Rice");
  const riceId = await stocked(fixture, rice, "2026-12-01");
  expect(await fixture.stock.freezePackage(fixture.home, { ...act(), package_id: riceId })).toMatchObject({ frozen: true, date: "2026-12-01", date_origin: "printed" });
});

test("D6: a frozen package can't be frozen again and a package that isn't frozen can't be thawed", async () => {
  const fixture = newFixture();
  const bread = await makeProduct(fixture, "Test Bread");
  const id = await stocked(fixture, bread, "2026-03-03");
  expect(await refusal(() => fixture.stock.thawPackage(fixture.home, { ...act(), package_id: id }))).toEqual({ code: "package_not_frozen", package_id: id });
  await fixture.stock.freezePackage(fixture.home, { ...act(), package_id: id });
  expect(await refusal(() => fixture.stock.freezePackage(fixture.home, { ...act(), package_id: id }))).toEqual({ code: "package_already_frozen", package_id: id });
});

test("D6: an opened package can be frozen and stays opened", async () => {
  const fixture = newFixture();
  const sauce = await makeProduct(fixture, "Test Sauce");
  await setShelfLife(fixture, sauce, { frozen_days: 100 });
  const id = await stocked(fixture, sauce, "2026-03-03");
  await fixture.stock.openPackage(fixture.home, { ...act(), package_id: id });
  expect(await fixture.stock.freezePackage(fixture.home, { ...act(), package_id: id })).toMatchObject({ frozen: true, opened_at: "2026-03-01T10:00:00.000Z", date: "2026-06-09" });
});

test("rule 6.9: sending the same action with the same movement ID again changes nothing; the ID can't be used for anything else", async () => {
  const fixture = newFixture();
  const pesto = await makeProduct(fixture, "Test Pesto");
  await setShelfLife(fixture, pesto, { opened_days: 5, frozen_days: 100 });
  const id = await stocked(fixture, pesto, "2026-09-01");
  const other = await stocked(fixture, pesto, "2026-09-01");
  const movement = act();

  const first = await fixture.stock.openPackage(fixture.home, { ...movement, package_id: id });
  fixture.advance(DAY);
  expect(await fixture.stock.openPackage(fixture.home, { ...movement, package_id: id })).toEqual(first);
  expect(await fixture.stock.listMovements(fixture.home, { package_id: id })).toHaveLength(2);

  expect(await refusal(() => fixture.stock.openPackage(fixture.home, { ...movement, package_id: other }))).toEqual({ code: "movement_id_in_use", movement_id: movement.movement_id });
  expect(await refusal(() => fixture.stock.freezePackage(fixture.home, { ...movement, package_id: id }))).toEqual({ code: "movement_id_in_use", movement_id: movement.movement_id });
  expect((await fixture.stock.listPackages(fixture.home, { product_id: pesto, include_removed: false })).filter((row) => row.opened_at !== null)).toHaveLength(1);
});

test("a change moves the package's updated_at forward, even within one millisecond", async () => {
  const fixture = newFixture();
  const pesto = await makeProduct(fixture, "Test Pesto");
  await setShelfLife(fixture, pesto, { frozen_days: 100, thawed_days: 3 });
  const id = await stocked(fixture, pesto, "2026-09-01");
  const [added] = await fixture.stock.listPackages(fixture.home, { product_id: pesto, include_removed: false });
  const frozen = await fixture.stock.freezePackage(fixture.home, { ...act(), package_id: id });
  const thawed = await fixture.stock.thawPackage(fixture.home, { ...act(), package_id: id });
  expect(added !== undefined && frozen.updated_at > added.updated_at && thawed.updated_at > frozen.updated_at).toBe(true);
});

test("a missing package, or another household's, is not found; changing needs stock:write", async () => {
  const fixture = newFixture();
  const pesto = await makeProduct(fixture, "Test Pesto");
  const id = await stocked(fixture, pesto, "2026-09-01");
  const missing = newId(PackageId);
  expect(await refusal(() => fixture.stock.openPackage(fixture.home, { ...act(), package_id: missing }))).toEqual({ code: "package_not_found", package_id: missing });
  expect(await refusal(() => fixture.stock.openPackage(fixture.other, { ...act(), package_id: id }))).toEqual({ code: "package_not_found", package_id: id });
  const readOnly = { ...fixture.home, permissions: ["catalog:read", "stock:read"] } as const;
  expect(await refusal(() => fixture.stock.openPackage(readOnly, { ...act(), package_id: id }))).toEqual({ code: "permission_denied", permission: "stock:write" });
});
