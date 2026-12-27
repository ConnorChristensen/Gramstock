// Tests of putting packages into stock (D1, B3, C6, B9a): the full size as remaining and sealed, the
// date typed from the package or the default for its state, loose products asking for an amount, a
// multipack barcode adding several packages, and foods that are never kept in stock.
import { expect, test } from "bun:test";
import { PackageId, FoodId, newId } from "@gramstock/shared/ids";
import { contextFor, day, DAY, makeCategory, makeProduct, newFixture, refusal, setShelfLife } from "./support.ts";

const ids = (count: number): PackageId[] => Array.from({ length: count }, () => newId(PackageId));

test("D1: a package is added sealed, with its full size as the remaining amount, and logged as a movement", async () => {
  const fixture = newFixture();
  const milk = await makeProduct(fixture, "Test Milk 1 L", { measure: "ml", size: 1000 });
  const [id] = ids(1);
  if (id === undefined) {
    throw new Error("no id");
  }
  const added = await fixture.stock.addPackages(fixture.home, { ids: [id], product_id: milk, date: day("2026-03-10") });

  expect(added).toHaveLength(1);
  const [milkPackage] = added;
  expect(milkPackage).toMatchObject({
    id,
    product_id: milk,
    opened_at: null,
    frozen: false,
    frozen_at: null,
    thawed_at: null,
    date: "2026-03-10",
    date_origin: "printed",
    added_via: "manual",
    removed_at: null,
    removed_as: null,
  });
  expect<number | undefined>(milkPackage?.size).toBe(1_000_000); // whole thousandths of a ml
  expect<number | undefined>(milkPackage?.remaining).toBe(1_000_000);

  const movements = await fixture.stock.listMovements(fixture.home, { package_id: id });
  expect(movements).toHaveLength(1);
  expect(movements[0]).toMatchObject({ kind: "add", package_id: id, person_id: fixture.home.person, previous_date: null, reverses_id: null });
  expect<number | null | undefined>(movements[0]?.amount).toBe(1_000_000);
  expect<string | undefined>(movements[0]?.occurred_at).toBe("2026-03-01T10:00:00.000Z");
});

test("C6: a date typed from the package wins over the default", async () => {
  const fixture = newFixture();
  const rice = await makeProduct(fixture, "Test Rice");
  await setShelfLife(fixture, rice, { date_type: "best_before", sealed_days: 100 });
  const [typed, defaulted] = ids(2);
  if (typed === undefined || defaulted === undefined) {
    throw new Error("no ids");
  }
  const [a] = await fixture.stock.addPackages(fixture.home, { ids: [typed], product_id: rice, date: day("2026-04-01") });
  const [b] = await fixture.stock.addPackages(fixture.home, { ids: [defaulted], product_id: rice });
  expect(a).toMatchObject({ date: "2026-04-01", date_origin: "printed" });
  expect(b).toMatchObject({ date: "2026-06-09", date_origin: "default" }); // 2026-03-01 + 100 days
});

test("C2: the default date is today plus the sealed shelf life, inherited from a category", async () => {
  const fixture = newFixture();
  const pasta = makeCategory(fixture, "Test Pasta");
  const penne = await makeProduct(fixture, "Test Penne", { parents: [pasta] });
  await setShelfLife(fixture, pasta, { date_type: "best_before", sealed_days: 365 });
  const [added] = await fixture.stock.addPackages(fixture.home, { ids: ids(1), product_id: penne });
  expect<string | null | undefined>(added?.date).toBe("2027-03-01");
});

test("D14: today is the household's day: late in the evening UTC it is already tomorrow in Auckland", async () => {
  const fixture = newFixture();
  const rice = await makeProduct(fixture, "Test Rice");
  await setShelfLife(fixture, rice, { date_type: "best_before", sealed_days: 10 });
  fixture.advance(10 * 3_600_000); // 2026-03-01 20:00 UTC = 2026-03-02 09:00 in Auckland (summer time)
  const auckland = contextFor(undefined, "Pacific/Auckland");
  const [inAuckland] = await fixture.stock.addPackages(auckland, { ids: ids(1), product_id: rice });
  const [inLondon] = await fixture.stock.addPackages(fixture.home, { ids: ids(1), product_id: rice });
  expect<string | null | undefined>(inAuckland?.date).toBe("2026-03-12");
  expect<string | null | undefined>(inLondon?.date).toBe("2026-03-11");
});

test("decision 7: with no shelf-life setting for the package's state and no typed date, the add is refused", async () => {
  const fixture = newFixture();
  const rice = await makeProduct(fixture, "Test Rice");
  const [id] = ids(1);
  if (id === undefined) {
    throw new Error("no id");
  }
  expect(await refusal(() => fixture.stock.addPackages(fixture.home, { ids: [id], product_id: rice }))).toEqual({ code: "date_required", product_id: rice });
  expect(await fixture.stock.listPackages(fixture.home, { product_id: rice, include_removed: false })).toEqual([]);
  // A typed date is enough, even without any setting.
  const [added] = await fixture.stock.addPackages(fixture.home, { ids: [id], product_id: rice, date: day("2026-05-05") });
  expect<string | null | undefined>(added?.date).toBe("2026-05-05");
});

test("decision 7: a setting for another state doesn't give a date: a sealed default doesn't help a frozen package", async () => {
  const fixture = newFixture();
  const peas = await makeProduct(fixture, "Test Peas");
  await setShelfLife(fixture, peas, { date_type: "best_before", sealed_days: 30, usually_frozen: true });
  expect(await refusal(() => fixture.stock.addPackages(fixture.home, { ids: ids(1), product_id: peas }))).toEqual({ code: "date_required", product_id: peas });
});

test("B6: a setting the categories disagree on has no value, so the add needs a typed date until the household picks", async () => {
  const fixture = newFixture();
  const chilled = makeCategory(fixture, "Test Chilled");
  const snacks = makeCategory(fixture, "Test Snacks");
  const dip = await makeProduct(fixture, "Test Dip", { parents: [chilled, snacks] });
  await setShelfLife(fixture, chilled, { sealed_days: 7 });
  await setShelfLife(fixture, snacks, { sealed_days: 90 });
  expect(await refusal(() => fixture.stock.addPackages(fixture.home, { ids: ids(1), product_id: dip }))).toEqual({ code: "date_required", product_id: dip });
  fixture.catalog.choose(fixture.home, dip, "stock.shelf_life", chilled);
  const [added] = await fixture.stock.addPackages(fixture.home, { ids: ids(1), product_id: dip });
  expect<string | null | undefined>(added?.date).toBe("2026-03-08");
});

test("C1: a food that doesn't expire gets packages with no date, and a typed date is refused", async () => {
  const fixture = newFixture();
  const salt = await makeProduct(fixture, "Test Salt");
  await setShelfLife(fixture, salt, { date_type: "none" });
  const [added] = await fixture.stock.addPackages(fixture.home, { ids: ids(1), product_id: salt });
  expect(added).toMatchObject({ date: null, date_origin: "default" });
  expect(await refusal(() => fixture.stock.addPackages(fixture.home, { ids: ids(1), product_id: salt, date: day("2030-01-01") }))).toEqual({
    code: "food_does_not_expire",
    product_id: salt,
  });
});

test("D1: a food usually stored frozen is added frozen, with its date from the frozen shelf life", async () => {
  const fixture = newFixture();
  const peas = await makeProduct(fixture, "Test Peas");
  await setShelfLife(fixture, peas, { date_type: "best_before", sealed_days: 30, frozen_days: 300, usually_frozen: true });
  const [added] = await fixture.stock.addPackages(fixture.home, { ids: ids(1), product_id: peas });
  expect(added).toMatchObject({ frozen: true, frozen_at: "2026-03-01T10:00:00.000Z", thawed_at: null, date: "2026-12-26", date_origin: "default" });
});

test("D1: a loose product asks for an amount, which becomes the package's size and remaining", async () => {
  const fixture = newFixture();
  const bananas = await makeProduct(fixture, "Test Bananas", { loose: true, size: null });
  const id = newId(PackageId);
  expect(await refusal(() => fixture.stock.addPackages(fixture.home, { ids: [id], product_id: bananas, date: day("2026-03-08") }))).toEqual({
    code: "amount_required",
    product_id: bananas,
  });
  const [added] = await fixture.stock.addPackages(fixture.home, { ids: [id], product_id: bananas, amount: 1.234, date: day("2026-03-08") });
  expect<number | undefined>(added?.size).toBe(1234);
  expect<number | undefined>(added?.remaining).toBe(1234);
});

test("D1: an amount that is zero, negative or has more than 3 decimals is refused, never rounded", async () => {
  const fixture = newFixture();
  const bananas = await makeProduct(fixture, "Test Bananas", { loose: true, size: null });
  const date = day("2026-03-08");
  const add = (amount: number) => fixture.stock.addPackages(fixture.home, { ids: ids(1), product_id: bananas, amount, date });
  expect(await refusal(() => add(0))).toEqual({ code: "invalid_input", field: "amount", reason: "too_small" });
  expect(await refusal(() => add(-5))).toEqual({ code: "invalid_amount", field: "amount", reason: "negative_amount" });
  expect(await refusal(() => add(0.0005))).toEqual({ code: "invalid_amount", field: "amount", reason: "too_many_decimals" });
  expect(await refusal(() => add(2_000_000_000))).toEqual({ code: "invalid_amount", field: "amount", reason: "amount_too_large" });
});

test("D1: a product with a package size takes no other amount, and one with neither size nor loose has nothing to add", async () => {
  const fixture = newFixture();
  const milk = await makeProduct(fixture, "Test Milk", { measure: "ml", size: 1000 });
  const mystery = await makeProduct(fixture, "Test Mystery", { size: null });
  const date = day("2026-03-08");
  expect(await refusal(() => fixture.stock.addPackages(fixture.home, { ids: ids(1), product_id: milk, amount: 500, date }))).toEqual({
    code: "amount_not_allowed",
    product_id: milk,
  });
  expect(await refusal(() => fixture.stock.addPackages(fixture.home, { ids: ids(1), product_id: mystery, date }))).toEqual({
    code: "package_size_unknown",
    product_id: mystery,
  });
});

test("B3: scanning a barcode adds the product's package, logged as added by scan", async () => {
  const fixture = newFixture();
  const milk = await makeProduct(fixture, "Test Milk 1 L", { measure: "ml", size: 1000 });
  fixture.catalog.addBarcode(fixture.home, "4000000000001", milk);
  const [id] = ids(1);
  if (id === undefined) {
    throw new Error("no id");
  }
  const added = await fixture.stock.scanIn(fixture.home, { barcode: "4000000000001", ids: [id], date: day("2026-03-07") });
  expect(added).toHaveLength(1);
  expect(added[0]).toMatchObject({ id, product_id: milk, added_via: "scan", date: "2026-03-07" });
});

test("B3: a multipack's barcode adds one package per pack, each with its own ID; the wrong number of IDs is refused", async () => {
  const fixture = newFixture();
  const cola = await makeProduct(fixture, "Test Cola 330 ml", { measure: "ml", size: 330 });
  fixture.catalog.addBarcode(fixture.home, "4000000000006", cola, 6);
  const date = day("2026-09-01");
  expect(await refusal(() => fixture.stock.scanIn(fixture.home, { barcode: "4000000000006", ids: ids(1), date }))).toEqual({
    code: "package_count_mismatch",
    expected: 6,
    given: 1,
  });
  expect(await fixture.stock.listPackages(fixture.home, { product_id: cola, include_removed: false })).toEqual([]);

  const six = ids(6);
  const added = await fixture.stock.scanIn(fixture.home, { barcode: "4000000000006", ids: six, date });
  expect(added.map((row) => row.id)).toEqual(six);
  expect(added.every((row) => row.size === 330_000 && row.remaining === 330_000 && row.added_via === "scan")).toBe(true);
  expect(await fixture.stock.listPackages(fixture.home, { product_id: cola, include_removed: false })).toHaveLength(6);
});

test("B3: a barcode's own amount is the size of each package it adds, for a loose product or instead of the package size", async () => {
  const fixture = newFixture();
  const sprouts = await makeProduct(fixture, "Test Sprouts", { loose: true, size: null });
  const beans = await makeProduct(fixture, "Test Beans", { size: 400 });
  fixture.catalog.addBarcode(fixture.home, "2000000000001", sprouts, 1, 500);
  fixture.catalog.addBarcode(fixture.home, "2000000000002", sprouts, 1, 750);
  fixture.catalog.addBarcode(fixture.home, "2000000000003", beans, 2, 800);
  const date = day("2026-12-01");
  const scan = async (barcode: string, count = 1) => (await fixture.stock.scanIn(fixture.home, { barcode, ids: ids(count), date })).map((row) => [row.size / 1000, row.remaining / 1000]);
  expect(await scan("2000000000001")).toEqual([[500, 500]]);
  expect(await scan("2000000000002")).toEqual([[750, 750]]);
  expect(await scan("2000000000003", 2)).toEqual([[800, 800], [800, 800]]);
  expect(await refusal(() => fixture.stock.scanIn(fixture.home, { barcode: "2000000000001", ids: ids(1), amount: 100, date }))).toEqual({ code: "amount_not_allowed", product_id: sprouts });
});

test("D1, B4: scanning a loose product's barcode asks for the amount", async () => {
  const fixture = newFixture();
  const rice = await makeProduct(fixture, "Test Bulk Rice", { loose: true, size: null });
  fixture.catalog.addBarcode(fixture.home, "2000000000001", rice);
  const date = day("2026-12-01");
  expect(await refusal(() => fixture.stock.scanIn(fixture.home, { barcode: "2000000000001", ids: ids(1), date }))).toEqual({ code: "amount_required", product_id: rice });
  const [added] = await fixture.stock.scanIn(fixture.home, { barcode: "2000000000001", ids: ids(1), amount: 750, date });
  expect<number | undefined>(added?.size).toBe(750_000);
});

test("an unknown barcode is refused", async () => {
  const fixture = newFixture();
  const milk = await makeProduct(fixture, "Test Milk", { measure: "ml", size: 1000 });
  fixture.catalog.addBarcode(fixture.home, "4000000000001", milk);
  expect(await refusal(() => fixture.stock.scanIn(fixture.home, { barcode: "4999999999999", ids: ids(1), date: day("2026-03-07") }))).toEqual({
    code: "barcode_not_found",
    barcode: "4999999999999",
  });
});

test("rule 6.8: sending the same add again returns the same packages and logs nothing twice; the same ID for a different package is refused", async () => {
  const fixture = newFixture();
  const rice = await makeProduct(fixture, "Test Rice");
  await setShelfLife(fixture, rice, { date_type: "best_before", sealed_days: 10 });
  const two = ids(2);
  const first = await fixture.stock.addPackages(fixture.home, { ids: two, product_id: rice });
  fixture.advance(DAY); // the default date would differ today, but the repeat must not care
  const again = await fixture.stock.addPackages(fixture.home, { ids: two, product_id: rice });
  expect(again).toEqual(first);
  for (const row of first) {
    expect(await fixture.stock.listMovements(fixture.home, { package_id: row.id })).toHaveLength(1);
  }

  const [taken] = two;
  if (taken === undefined) {
    throw new Error("no id");
  }
  expect(await refusal(() => fixture.stock.addPackages(fixture.home, { ids: [taken], product_id: rice, date: day("2026-04-04") }))).toEqual({
    code: "package_id_in_use",
    package_id: taken,
  });
  const lentils = await makeProduct(fixture, "Test Lentils");
  expect(await refusal(() => fixture.stock.addPackages(fixture.home, { ids: [taken], product_id: lentils, date: day("2026-04-04") }))).toEqual({
    code: "package_id_in_use",
    package_id: taken,
  });
});

test("an add is all or nothing: a taken ID among new ones adds none of them", async () => {
  const fixture = newFixture();
  const rice = await makeProduct(fixture, "Test Rice");
  const lentils = await makeProduct(fixture, "Test Lentils");
  const date = day("2026-05-05");
  const [taken] = await fixture.stock.addPackages(fixture.home, { ids: ids(1), product_id: lentils, date });
  const fresh = newId(PackageId);
  if (taken === undefined) {
    throw new Error("no package");
  }
  expect(await refusal(() => fixture.stock.addPackages(fixture.home, { ids: [fresh, taken.id], product_id: rice, date }))).toMatchObject({ code: "package_id_in_use" });
  expect(await fixture.stock.listPackages(fixture.home, { product_id: rice, include_removed: false })).toEqual([]);
});

test("only products can be added: a category, a missing food, or an archived product is refused", async () => {
  const fixture = newFixture();
  const pasta = makeCategory(fixture, "Test Pasta");
  const old = await makeProduct(fixture, "Test Old");
  fixture.catalog.archive(fixture.home, old);
  const missing = newId(FoodId);
  const date = day("2026-05-05");
  expect(await refusal(() => fixture.stock.addPackages(fixture.home, { ids: ids(1), product_id: pasta, date }))).toEqual({ code: "not_a_product", food_id: pasta });
  expect(await refusal(() => fixture.stock.addPackages(fixture.home, { ids: ids(1), product_id: old, date }))).toEqual({ code: "food_archived", food_id: old });
  expect(await refusal(() => fixture.stock.addPackages(fixture.home, { ids: ids(1), product_id: missing, date }))).toEqual({ code: "food_not_found", food_id: missing });
});

test("the IDs of one call must be 1 to 100 and all different", async () => {
  const fixture = newFixture();
  const rice = await makeProduct(fixture, "Test Rice");
  const date = day("2026-05-05");
  const same = newId(PackageId);
  expect(await refusal(() => fixture.stock.addPackages(fixture.home, { ids: [same, same], product_id: rice, date }))).toMatchObject({ code: "invalid_input", field: "ids", reason: "duplicate_ids" });
  expect(await refusal(() => fixture.stock.addPackages(fixture.home, { ids: [], product_id: rice, date }))).toMatchObject({ code: "invalid_input", field: "ids" });
  expect(await refusal(() => fixture.stock.addPackages(fixture.home, { ids: ids(101), product_id: rice, date }))).toMatchObject({ code: "invalid_input", field: "ids" });
});

test("adding needs stock:write", async () => {
  const fixture = newFixture();
  const rice = await makeProduct(fixture, "Test Rice");
  const readOnly = { ...fixture.home, permissions: ["catalog:read", "stock:read"] } as const;
  expect(await refusal(() => fixture.stock.addPackages(readOnly, { ids: ids(1), product_id: rice, date: day("2026-05-05") }))).toEqual({
    code: "permission_denied",
    permission: "stock:write",
  });
});

test("B9a: a food marked not stocked can't be added or scanned in, and putting it back allows it again", async () => {
  const fixture = newFixture();
  const water = await makeProduct(fixture, "Test Tap Water", { measure: "ml", size: 1000 });
  fixture.catalog.addBarcode(fixture.home, "4000000000099", water);
  const date = day("2026-05-05");
  await fixture.stock.setNotStocked(fixture.home, { food_id: water, not_stocked: true });
  await fixture.stock.setNotStocked(fixture.home, { food_id: water, not_stocked: true }); // repeating changes nothing
  expect(await refusal(() => fixture.stock.addPackages(fixture.home, { ids: ids(1), product_id: water, date }))).toEqual({ code: "food_not_stocked", food_id: water });
  expect(await refusal(() => fixture.stock.scanIn(fixture.home, { barcode: "4000000000099", ids: ids(1), date }))).toEqual({ code: "food_not_stocked", food_id: water });
  await fixture.stock.setNotStocked(fixture.home, { food_id: water, not_stocked: false });
  await fixture.stock.setNotStocked(fixture.home, { food_id: water, not_stocked: false });
  expect(await fixture.stock.addPackages(fixture.home, { ids: ids(1), product_id: water, date })).toHaveLength(1);
});

test("B9a: a food that has packages can't be marked not stocked, nor can a category holding one", async () => {
  const fixture = newFixture();
  const drinks = makeCategory(fixture, "Test Drinks");
  const juice = await makeProduct(fixture, "Test Juice", { measure: "ml", size: 1000, parents: [drinks] });
  await fixture.stock.addPackages(fixture.home, { ids: ids(1), product_id: juice, date: day("2026-05-05") });
  expect(await refusal(() => fixture.stock.setNotStocked(fixture.home, { food_id: juice, not_stocked: true }))).toEqual({ code: "food_has_packages", food_id: juice });
  expect(await refusal(() => fixture.stock.setNotStocked(fixture.home, { food_id: drinks, not_stocked: true }))).toEqual({ code: "food_has_packages", food_id: drinks });
  // A category with nothing in stock can be marked, and so can a missing one not.
  const empty = makeCategory(fixture, "Test Empty");
  await fixture.stock.setNotStocked(fixture.home, { food_id: empty, not_stocked: true });
  const missing = newId(FoodId);
  expect(await refusal(() => fixture.stock.setNotStocked(fixture.home, { food_id: missing, not_stocked: true }))).toEqual({ code: "food_not_found", food_id: missing });
});

test("C1: a food with no date type can't get packages, typed date or not, until it has one", async () => {
  const fixture = newFixture();
  const rice = await makeProduct(fixture, "Test Rice", { dateType: null });
  fixture.catalog.addBarcode(fixture.home, "4000000000123", rice);
  const date = day("2026-05-05");
  const refused = { code: "date_type_required", product_id: rice } as const;
  expect(await refusal(() => fixture.stock.addPackages(fixture.home, { ids: ids(1), product_id: rice, date }))).toEqual(refused);
  expect(await refusal(() => fixture.stock.addPackages(fixture.home, { ids: ids(1), product_id: rice }))).toEqual(refused);
  expect(await refusal(() => fixture.stock.scanIn(fixture.home, { barcode: "4000000000123", ids: ids(1), date }))).toEqual(refused);
  expect(await fixture.stock.listPackages(fixture.home, { product_id: rice, include_removed: false })).toEqual([]);

  await setShelfLife(fixture, rice, { date_type: "use_by" });
  expect(await fixture.stock.addPackages(fixture.home, { ids: ids(1), product_id: rice, date })).toHaveLength(1);
});

test("C1, B6: the date type can come from a category; categories that disagree leave the food without one until the household picks", async () => {
  const fixture = newFixture();
  const dairy = makeCategory(fixture, "Test Dairy");
  await setShelfLife(fixture, dairy, { date_type: "use_by" });
  const milk = await makeProduct(fixture, "Test Milk", { parents: [dairy], dateType: null });
  const date = day("2026-05-05");
  expect(await fixture.stock.addPackages(fixture.home, { ids: ids(1), product_id: milk, date })).toHaveLength(1);

  const chilled = makeCategory(fixture, "Test Chilled");
  const snacks = makeCategory(fixture, "Test Snacks");
  await setShelfLife(fixture, chilled, { date_type: "use_by" });
  await setShelfLife(fixture, snacks, { date_type: "best_before" });
  const dip = await makeProduct(fixture, "Test Dip", { parents: [chilled, snacks], dateType: null });
  expect(await refusal(() => fixture.stock.addPackages(fixture.home, { ids: ids(1), product_id: dip, date }))).toEqual({ code: "date_type_required", product_id: dip });
  fixture.catalog.choose(fixture.home, dip, "stock.shelf_life", snacks);
  expect(await fixture.stock.addPackages(fixture.home, { ids: ids(1), product_id: dip, date })).toHaveLength(1);
});

test("D1: the request can say whether packages go straight into the freezer, over the product's default", async () => {
  const fixture = newFixture();
  const peas = await makeProduct(fixture, "Test Peas");
  await setShelfLife(fixture, peas, { date_type: "best_before", sealed_days: 30, frozen_days: 300, usually_frozen: true });
  const [thawed] = await fixture.stock.addPackages(fixture.home, { ids: ids(1), product_id: peas, frozen: false });
  expect(thawed).toMatchObject({ frozen: false, frozen_at: null, date: "2026-03-31" });

  const bread = await makeProduct(fixture, "Test Bread");
  await setShelfLife(fixture, bread, { date_type: "best_before", sealed_days: 3, frozen_days: 90 });
  const [id] = ids(1);
  if (id === undefined) {
    throw new Error("no id");
  }
  const request = { ids: [id], product_id: bread, frozen: true };
  const [frozen] = await fixture.stock.addPackages(fixture.home, request);
  expect(frozen).toMatchObject({ frozen: true, frozen_at: "2026-03-01T10:00:00.000Z", date: "2026-05-30" });
  // The same request again changes nothing; the same ID asking for the other place is refused.
  expect(await fixture.stock.addPackages(fixture.home, request)).toHaveLength(1);
  expect(await refusal(() => fixture.stock.addPackages(fixture.home, { ...request, frozen: false }))).toEqual({ code: "package_id_in_use", package_id: id });
});
