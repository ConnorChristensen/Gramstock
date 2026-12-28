// Tests of the catalog's events (ERD rule 6.11, section 12): every change anyone can see saves one
// event with the change, a repeated request that changes nothing saves none, a refused call saves none,
// and they are read oldest first, kept 30 days.
import { expect, test } from "bun:test";
import { FoodId, newId } from "@gramstock/shared/ids";
import type { CatalogEvent } from "@gramstock/catalog-contract/events";
import { makeCategory, makeProduct, newFixture, refusal } from "./support.ts";
import type { Fixture } from "./support.ts";

async function allEvents(fixture: Fixture): Promise<CatalogEvent[]> {
  return fixture.catalog.listEvents(fixture.home, { limit: 1000 });
}

/** The types and subjects of the events `work` publishes, in order. */
async function published(fixture: Fixture, work: () => Promise<unknown>): Promise<string[]> {
  const before = (await allEvents(fixture)).length;
  await work();
  fixture.advance(1);
  return (await allEvents(fixture)).slice(before).map((event) => event.type);
}

test("D18: a changed package size says what it was; another change, or a size that had none before, doesn't", async () => {
  const fixture = newFixture();
  const id = newId(FoodId);
  await fixture.catalog.createFood(fixture.home, { kind: "product", id, name: "Test Chocolate", measure: "g", package_size: 30 });
  const dataOf = async (change: { name?: string; package_size?: number; loose?: boolean }) => {
    const view = await fixture.catalog.getFood(fixture.home, { id });
    fixture.advance(1);
    await fixture.catalog.updateFood(fixture.home, { id, expected_updated_at: view.food.updated_at, ...change });
    return (await allEvents(fixture)).at(-1)?.data;
  };
  expect(await dataOf({ package_size: 300 })).toEqual({ previous_package_size: "30000" });
  expect(await dataOf({ name: "Test Dark Chocolate" })).toEqual({});
  expect(await dataOf({ loose: true })).toEqual({});
});

test("creating a product publishes one event; repeating the request publishes none", async () => {
  const fixture = newFixture();
  const id = newId(FoodId);
  const create = () => fixture.catalog.createFood(fixture.home, { kind: "product", id, name: "Test Milk 1 L", measure: "ml", package_size: 1000 });
  expect(await published(fixture, create)).toEqual(["catalog.food.created"]);
  expect(await published(fixture, create)).toEqual([]);
  const [event] = await allEvents(fixture);
  expect<string | undefined>(event?.subject).toBe(id);
});

test("a food created with a new and an existing category publishes a creation per new food and a change per new edge", async () => {
  const fixture = newFixture();
  const dairy = await makeCategory(fixture, "Test Dairy");
  const id = newId(FoodId);
  const types = await published(fixture, () =>
    fixture.catalog.createFood(fixture.home, {
      kind: "product",
      id,
      name: "Test Milk",
      measure: "ml",
      parents: [{ kind: "existing", id: dairy }, { kind: "new", id: newId(FoodId), name: "Test Drinks" }],
    }),
  );
  // The food, then each parent in turn: an existing one is just linked, a new one is made and then linked.
  expect(types).toEqual(["catalog.food.created", "catalog.membership.changed", "catalog.food.created", "catalog.membership.changed"]);
});

test("every other write publishes one event of its own type, and repeating it none", async () => {
  const fixture = newFixture();
  const dairy = await makeCategory(fixture, "Test Dairy");
  const milk = await makeProduct(fixture, "Test Milk");
  const updatedAt = (await fixture.catalog.getFood(fixture.home, { id: milk })).food.updated_at;
  fixture.advance(1000);

  const cases: { name: string; type: string; run: () => Promise<unknown> }[] = [
    { name: "updateFood", type: "catalog.food.changed", run: () => fixture.catalog.updateFood(fixture.home, { id: milk, expected_updated_at: updatedAt, name: "Test Whole Milk" }) },
    { name: "addMembership", type: "catalog.membership.changed", run: () => fixture.catalog.addMembership(fixture.home, { category_id: dairy, member_id: milk }) },
    { name: "setBarcode (new)", type: "catalog.barcode.changed", run: () => fixture.catalog.setBarcode(fixture.home, { barcode: "4000000000001", product_id: milk }) },
    { name: "replaceBarcode", type: "catalog.barcode.changed", run: () => fixture.catalog.replaceBarcode(fixture.home, { product_id: milk, barcode: "4000000000001", replacement: "4000000000002" }) },
    { name: "removeBarcode", type: "catalog.barcode.changed", run: () => fixture.catalog.removeBarcode(fixture.home, { barcode: "4000000000002" }) },
    { name: "chooseInheritance", type: "catalog.inheritance.changed", run: () => fixture.catalog.chooseInheritance(fixture.home, { food_id: milk, setting_key: "stock.shelf_life", winning_category_id: dairy }) },
    { name: "clearInheritance", type: "catalog.inheritance.changed", run: () => fixture.catalog.clearInheritance(fixture.home, { food_id: milk, setting_key: "stock.shelf_life" }) },
    { name: "removeMembership", type: "catalog.membership.changed", run: () => fixture.catalog.removeMembership(fixture.home, { category_id: dairy, member_id: milk }) },
    { name: "archiveFood", type: "catalog.food.archived", run: () => fixture.catalog.archiveFood(fixture.home, { id: milk }) },
  ];
  for (const { name, type, run } of cases) {
    expect({ name, types: await published(fixture, run) }).toEqual({ name, types: [type] });
    fixture.advance(1000);
  }

  // Sending the same removals again changes nothing, so they publish nothing.
  for (const again of [
    () => fixture.catalog.removeBarcode(fixture.home, { barcode: "4000000000002" }),
    () => fixture.catalog.clearInheritance(fixture.home, { food_id: milk, setting_key: "stock.shelf_life" }),
    () => fixture.catalog.removeMembership(fixture.home, { category_id: dairy, member_id: milk }),
    () => fixture.catalog.archiveFood(fixture.home, { id: milk }),
  ]) {
    expect(await published(fixture, again)).toEqual([]);
  }
});

test("an edit that changes nothing publishes nothing", async () => {
  const fixture = newFixture();
  const milk = await makeProduct(fixture, "Test Milk");
  const { food } = await fixture.catalog.getFood(fixture.home, { id: milk });
  expect(await published(fixture, () => fixture.catalog.updateFood(fixture.home, { id: milk, expected_updated_at: food.updated_at, name: "Test Milk" }))).toEqual([]);
});

test("events carry the subject and data of the change", async () => {
  const fixture = newFixture();
  const dairy = await makeCategory(fixture, "Test Dairy");
  const milk = await makeProduct(fixture, "Test Milk");
  await fixture.catalog.addMembership(fixture.home, { category_id: dairy, member_id: milk });
  await fixture.catalog.setBarcode(fixture.home, { barcode: "4000000000001", product_id: milk });
  const events = await allEvents(fixture);
  const membership = events.find((event) => event.type === "catalog.membership.changed");
  expect(membership?.subject).toBe(dairy);
  expect(membership?.data).toEqual({ member_id: milk });
  const barcode = events.find((event) => event.type === "catalog.barcode.changed");
  expect(barcode?.subject).toBe(milk);
  expect<string | undefined>(barcode?.data.barcode).toBe("4000000000001");
});

test("a refused call saves no event, and a call that fails half-way keeps none of its events", async () => {
  const fixture = newFixture();
  const milk = await makeProduct(fixture, "Test Milk");
  const before = (await allEvents(fixture)).length;
  // The new category is made first, then the edge to a category that is not one is refused: all of it is undone.
  const error = await refusal(() =>
    fixture.catalog.createFood(fixture.home, {
      kind: "product",
      id: newId(FoodId),
      name: "Test Yoghurt",
      measure: "g",
      parents: [{ kind: "new", id: newId(FoodId), name: "Test New" }, { kind: "existing", id: milk }],
    }),
  );
  expect(error.code).toBe("not_a_category");
  expect(await allEvents(fixture)).toHaveLength(before);
  expect(await refusal(() => fixture.catalog.setBarcode(fixture.home, { barcode: "40000001", product_id: newId(FoodId) }))).toMatchObject({ code: "food_not_found" });
  expect(await allEvents(fixture)).toHaveLength(before);
});

test("events come oldest first, can be read after an ID and in pages", async () => {
  const fixture = newFixture();
  for (const name of ["Test A", "Test B", "Test C"]) {
    await makeProduct(fixture, name);
  }
  const all = await allEvents(fixture);
  expect(all.map((event) => event.id)).toEqual([...all.map((event) => event.id)].sort());
  const firstPage = await fixture.catalog.listEvents(fixture.home, { limit: 2 });
  expect(firstPage).toEqual(all.slice(0, 2));
  const second = await fixture.catalog.listEvents(fixture.home, { after: firstPage[1]?.id ?? null, limit: 2 });
  expect(second).toEqual(all.slice(2));
});

test("reading events needs catalog:read", async () => {
  const fixture = newFixture();
  const noRead = { ...fixture.home, permissions: ["catalog:write" as const] };
  expect(await refusal(() => fixture.catalog.listEvents(noRead, {}))).toEqual({ code: "permission_denied", permission: "catalog:read" });
});

test("a bad page size is refused with its field", async () => {
  const fixture = newFixture();
  expect(await refusal(() => fixture.catalog.listEvents(fixture.home, { limit: 0 }))).toMatchObject({ code: "invalid_input", field: "limit" });
});

test("events older than 30 days are deleted, newer ones kept", async () => {
  const fixture = newFixture();
  await makeProduct(fixture, "Test Old");
  fixture.advance(29 * 86_400_000);
  await makeProduct(fixture, "Test Recent");
  fixture.advance(2 * 86_400_000);
  expect(await fixture.catalog.pruneEvents()).toBe(1);
  const left = await allEvents(fixture);
  expect(left).toHaveLength(1);
  expect(await fixture.catalog.pruneEvents()).toBe(0);
});

test("recording where a food came from publishes a change once, and again only when the source says something else", async () => {
  const fixture = newFixture();
  const food_id = await makeProduct(fixture, "Test Cola");
  const set = (categories: string[]) => () => fixture.catalog.setExternalRef(fixture.home, { food_id, source: "open_food_facts", external_id: "999", source_categories: categories });
  expect(await published(fixture, set(["en:colas"]))).toEqual(["catalog.food.changed"]);
  expect(await published(fixture, set(["en:colas"]))).toEqual([]);
  expect(await published(fixture, set([]))).toEqual(["catalog.food.changed"]);
  expect(await fixture.catalog.externalRefs(fixture.home, { ids: [food_id] })).toMatchObject([{ external_id: "999", source_categories: [] }]);
});
