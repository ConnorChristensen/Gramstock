// Tests of foods (B1, B16, B17): creating products and categories, categories made in place, repeating a
// create, editing with the version check (ERD rule 6.12), archiving (rule 6.3), and permissions.
import { expect, test } from "bun:test";
import type { CreateFoodInput } from "@gramstock/catalog-contract/inputs";
import { gram } from "@gramstock/shared/amounts/gram";
import { millilitre } from "@gramstock/shared/amounts/millilitre";
import { FoodId, newId } from "@gramstock/shared/ids";
import { contextFor, idsOf, makeCategory, makeProduct, namesOf, newFixture, refusal } from "./support.ts";

test("B1: a product has a name, a measure, a brand and a package size in that measure", async () => {
  const fixture = newFixture();
  const id = newId(FoodId);
  const view = await fixture.catalog.createFood(fixture.home, {
    kind: "product",
    id,
    name: "Test Milk 1 L",
    measure: "ml",
    brand: "Test Dairy",
    package_size: 1000,
  });
  expect(view.kind).toBe("product");
  expect(view.food.measure).toBe("ml");
  expect(view.food.archived_at).toBeNull();
  if (view.kind === "product") {
    expect<string | null>(view.product.brand).toBe("Test Dairy");
    expect(view.product.package_size).toBe(millilitre.of(1000));
    expect(view.product.loose).toBe(false);
  }
});

test("B1: a package size in grams is held as grams", async () => {
  const fixture = newFixture();
  const view = await fixture.catalog.createFood(fixture.home, {
    kind: "product",
    id: newId(FoodId),
    name: "Test Rice 500 g",
    measure: "g",
    package_size: 500.5,
  });
  expect(view.kind === "product" && view.product.package_size).toBe(gram.of(500.5));
});

test("B1: a category has a name and a measure and no product fields", async () => {
  const fixture = newFixture();
  const view = await fixture.catalog.createFood(fixture.home, { kind: "category", id: newId(FoodId), name: "Test Pasta", measure: "g" });
  expect(view.kind).toBe("category");
  expect("product" in view).toBe(false);
});

test("B1: a loose product (B4) is a product with no brand", async () => {
  const fixture = newFixture();
  const view = await fixture.catalog.createFood(fixture.home, { kind: "product", id: newId(FoodId), name: "Test Bananas", measure: "g", loose: true });
  expect(view.kind === "product" && view.product.loose).toBe(true);
  expect(view.kind === "product" && view.product.package_size).toBeNull();
});

test("B4: a loose product with a brand is refused", async () => {
  const fixture = newFixture();
  const id = newId(FoodId);
  const error = await refusal(() =>
    fixture.catalog.createFood(fixture.home, { kind: "product", id, name: "Test Bananas", measure: "g", loose: true, brand: "Test Brand" }),
  );
  expect(error).toEqual({ code: "loose_product_has_no_brand", food_id: id });
});

test("a name is stored in NFC without surrounding spaces, and an empty one is refused", async () => {
  const fixture = newFixture();
  const view = await fixture.catalog.createFood(fixture.home, { kind: "category", id: newId(FoodId), name: "  Cre\u0300me  ", measure: "g" });
  expect<string>(view.food.name).toBe("Cr\u00e8me");
  const error = await refusal(() => fixture.catalog.createFood(fixture.home, { kind: "category", id: newId(FoodId), name: "   ", measure: "g" }));
  expect(error).toMatchObject({ code: "invalid_input", field: "name" });
});

test("a package size with more than 3 decimals, or zero, is refused, not rounded", async () => {
  const fixture = newFixture();
  const tooPrecise = await refusal(() =>
    fixture.catalog.createFood(fixture.home, { kind: "product", id: newId(FoodId), name: "Test A", measure: "g", package_size: 1.2345 }),
  );
  expect(tooPrecise).toEqual({ code: "invalid_amount", field: "package_size", reason: "too_many_decimals" });
  const negative = await refusal(() =>
    fixture.catalog.createFood(fixture.home, { kind: "product", id: newId(FoodId), name: "Test B", measure: "g", package_size: -5 }),
  );
  expect(negative).toEqual({ code: "invalid_amount", field: "package_size", reason: "negative_amount" });
  const zero = await refusal(() =>
    fixture.catalog.createFood(fixture.home, { kind: "product", id: newId(FoodId), name: "Test C", measure: "g", package_size: 0 }),
  );
  expect(zero).toEqual({ code: "invalid_input", field: "package_size", reason: "too_small" });
});

test("B16: a category is made in place with the product, takes its measure, and holds it", async () => {
  const fixture = newFixture();
  const product = newId(FoodId);
  const category = newId(FoodId);
  await fixture.catalog.createFood(fixture.home, {
    kind: "product",
    id: product,
    name: "Test Milk 1 L",
    measure: "ml",
    parents: [{ kind: "new", id: category, name: "Test Milk" }],
  });
  const made = await fixture.catalog.getFood(fixture.home, { id: category });
  expect(made.kind).toBe("category");
  expect(made.food.measure).toBe("ml");
  expect(idsOf(await fixture.catalog.browse(fixture.home, { category_id: category }))).toEqual([product]);
  expect(idsOf(await fixture.catalog.parents(fixture.home, { id: product }))).toEqual([category]);
});

test("B16: a product with no category is valid, and a food can go in an existing category and a new one at once", async () => {
  const fixture = newFixture();
  const lonely = await makeProduct(fixture, "Test Lonely");
  expect(await fixture.catalog.parents(fixture.home, { id: lonely })).toEqual([]);

  const snacks = await makeCategory(fixture, "Test Snacks");
  const bar = newId(FoodId);
  const chocolate = newId(FoodId);
  await fixture.catalog.createFood(fixture.home, {
    kind: "product",
    id: bar,
    name: "Test Bar",
    measure: "g",
    parents: [
      { kind: "existing", id: snacks },
      { kind: "new", id: chocolate, name: "Test Chocolate" },
    ],
  });
  expect(namesOf(await fixture.catalog.parents(fixture.home, { id: bar }))).toEqual(["Test Chocolate", "Test Snacks"]);
});

test("B16: a category made in place for a category", async () => {
  const fixture = newFixture();
  const sweets = newId(FoodId);
  const chocolate = newId(FoodId);
  await fixture.catalog.createFood(fixture.home, {
    kind: "category",
    id: chocolate,
    name: "Test Chocolate",
    measure: "g",
    parents: [{ kind: "new", id: sweets, name: "Test Sweets" }],
  });
  expect(await fixture.catalog.ancestors(fixture.home, { id: chocolate })).toEqual([{ category: sweets, distance: 1 }]);
});

test("a parent that is a product, or missing, is refused and nothing from the call is kept", async () => {
  const fixture = newFixture();
  const rice = await makeProduct(fixture, "Test Rice");
  const id = newId(FoodId);
  const notCategory = await refusal(() =>
    fixture.catalog.createFood(fixture.home, {
      kind: "product",
      id,
      name: "Test Basmati",
      measure: "g",
      parents: [{ kind: "new", id: newId(FoodId), name: "Test New Category" }, { kind: "existing", id: rice }],
    }),
  );
  expect(notCategory).toEqual({ code: "not_a_category", food_id: rice });
  expect(await refusal(() => fixture.catalog.getFood(fixture.home, { id }))).toEqual({ code: "food_not_found", food_id: id });
  expect(namesOf(await fixture.catalog.browse(fixture.home, { category_id: null }))).toEqual(["Test Rice"]);

  const missing = newId(FoodId);
  const notFound = await refusal(() =>
    fixture.catalog.createFood(fixture.home, { kind: "product", id: newId(FoodId), name: "Test X", measure: "g", parents: [{ kind: "existing", id: missing }] }),
  );
  expect(notFound).toEqual({ code: "food_not_found", food_id: missing });
});

test("ERD 6.8: sending the same create again changes nothing; a different food with the same ID is refused", async () => {
  const fixture = newFixture();
  const id = newId(FoodId);
  const category = newId(FoodId);
  const request: CreateFoodInput = {
    kind: "product",
    id,
    name: "Test Milk 1 L",
    measure: "ml",
    brand: "Test Dairy",
    package_size: 1000,
    parents: [{ kind: "new", id: category, name: "Test Milk" }],
  };
  const first = await fixture.catalog.createFood(fixture.home, request);
  fixture.advance(5000);
  const second = await fixture.catalog.createFood(fixture.home, request);
  expect(second).toEqual(first);
  expect(await fixture.catalog.browse(fixture.home, { category_id: category })).toHaveLength(1);

  const different = await refusal(() => fixture.catalog.createFood(fixture.home, { ...request, name: "Test Milk 2 L" }));
  expect(different).toEqual({ code: "id_in_use", food_id: id });
  const asCategory = await refusal(() => fixture.catalog.createFood(fixture.home, { kind: "category", id, name: "Test Milk 1 L", measure: "ml" }));
  expect(asCategory).toEqual({ code: "id_in_use", food_id: id });
});

test("an ID already used by a food of another kind can't be the new category of a create", async () => {
  const fixture = newFixture();
  const rice = await makeProduct(fixture, "Test Rice");
  const error = await refusal(() =>
    fixture.catalog.createFood(fixture.home, {
      kind: "product",
      id: newId(FoodId),
      name: "Test Basmati",
      measure: "g",
      parents: [{ kind: "new", id: rice, name: "Test Rice" }],
    }),
  );
  expect(error).toEqual({ code: "id_in_use", food_id: rice });
});

test("editing a food changes what was sent and moves updated_at forward", async () => {
  const fixture = newFixture();
  const id = newId(FoodId);
  const created = await fixture.catalog.createFood(fixture.home, { kind: "product", id, name: "Test Rice", measure: "g", brand: "Test Brand", package_size: 500 });
  fixture.advance(1000);
  const edited = await fixture.catalog.updateFood(fixture.home, { id, expected_updated_at: created.food.updated_at, name: "Test Basmati Rice", package_size: 1000 });
  expect<string>(edited.food.name).toBe("Test Basmati Rice");
  expect(edited.kind === "product" && edited.product.package_size).toBe(gram.of(1000));
  expect<string | null>(edited.kind === "product" ? edited.product.brand : null).toBe("Test Brand");
  expect(edited.food.updated_at > created.food.updated_at).toBe(true);
  expect(edited.food.created_at).toBe(created.food.created_at);
});

test("editing with null clears the brand and the package size", async () => {
  const fixture = newFixture();
  const id = newId(FoodId);
  const created = await fixture.catalog.createFood(fixture.home, { kind: "product", id, name: "Test Rice", measure: "g", brand: "Test Brand", package_size: 500 });
  const edited = await fixture.catalog.updateFood(fixture.home, { id, expected_updated_at: created.food.updated_at, brand: null, package_size: null });
  expect(edited.kind === "product" && edited.product.brand).toBeNull();
  expect(edited.kind === "product" && edited.product.package_size).toBeNull();
});

test("ERD 6.12: saving over a newer version is refused with the current version", async () => {
  const fixture = newFixture();
  const id = newId(FoodId);
  const created = await fixture.catalog.createFood(fixture.home, { kind: "category", id, name: "Test Pasta", measure: "g" });
  fixture.advance(1000);
  const theirs = await fixture.catalog.updateFood(fixture.home, { id, expected_updated_at: created.food.updated_at, name: "Test Noodles" });
  const mine = await refusal(() => fixture.catalog.updateFood(fixture.home, { id, expected_updated_at: created.food.updated_at, name: "Test Spaghetti" }));
  expect(mine).toEqual({ code: "changed_since_read", food_id: id, current_updated_at: theirs.food.updated_at });
  expect<string>((await fixture.catalog.getFood(fixture.home, { id })).food.name).toBe("Test Noodles");
});

test("ERD 6.12: two edits in the same millisecond still get different versions", async () => {
  const fixture = newFixture();
  const id = newId(FoodId);
  const created = await fixture.catalog.createFood(fixture.home, { kind: "category", id, name: "Test Pasta", measure: "g" });
  const first = await fixture.catalog.updateFood(fixture.home, { id, expected_updated_at: created.food.updated_at, name: "Test Noodles" });
  expect(first.food.updated_at).not.toBe(created.food.updated_at);
  const stale = await refusal(() => fixture.catalog.updateFood(fixture.home, { id, expected_updated_at: created.food.updated_at, name: "Test Spaghetti" }));
  expect(stale.code).toBe("changed_since_read");
});

test("an edit that changes nothing keeps the version", async () => {
  const fixture = newFixture();
  const id = newId(FoodId);
  const created = await fixture.catalog.createFood(fixture.home, { kind: "category", id, name: "Test Pasta", measure: "g" });
  fixture.advance(1000);
  const same = await fixture.catalog.updateFood(fixture.home, { id, expected_updated_at: created.food.updated_at, name: "Test Pasta" });
  expect(same.food.updated_at).toBe(created.food.updated_at);
});

test("product fields on a category are refused; making a product loose is refused while it has a brand", async () => {
  const fixture = newFixture();
  const category = newId(FoodId);
  const made = await fixture.catalog.createFood(fixture.home, { kind: "category", id: category, name: "Test Pasta", measure: "g" });
  expect(await refusal(() => fixture.catalog.updateFood(fixture.home, { id: category, expected_updated_at: made.food.updated_at, brand: "Test Brand" }))).toEqual({
    code: "not_a_product",
    food_id: category,
  });

  const branded = newId(FoodId);
  const brandedView = await fixture.catalog.createFood(fixture.home, { kind: "product", id: branded, name: "Test Rice", measure: "g", brand: "Test Brand" });
  expect(await refusal(() => fixture.catalog.updateFood(fixture.home, { id: branded, expected_updated_at: brandedView.food.updated_at, loose: true }))).toEqual({
    code: "loose_product_has_no_brand",
    food_id: branded,
  });
});

test("ERD 6.3: an archived food stays readable, leaves the lists, and can't be edited or added to", async () => {
  const fixture = newFixture();
  const pasta = await makeCategory(fixture, "Test Pasta");
  const penne = await makeProduct(fixture, "Test Penne", [pasta]);
  const archived = await fixture.catalog.archiveFood(fixture.home, { id: penne });
  expect(archived.food.archived_at).not.toBeNull();

  expect<string>((await fixture.catalog.getFood(fixture.home, { id: penne })).food.name).toBe("Test Penne");
  expect(await fixture.catalog.browse(fixture.home, { category_id: pasta })).toEqual([]);
  expect(await fixture.catalog.browse(fixture.home, { category_id: null })).toHaveLength(1);
  expect(await refusal(() => fixture.catalog.updateFood(fixture.home, { id: penne, expected_updated_at: archived.food.updated_at, name: "Test X" }))).toEqual({
    code: "food_archived",
    food_id: penne,
  });
  const newPasta = await makeCategory(fixture, "Test Other Pasta");
  expect(await refusal(() => fixture.catalog.addMembership(fixture.home, { category_id: newPasta, member_id: penne }))).toEqual({
    code: "food_archived",
    food_id: penne,
  });
});

test("archiving twice changes nothing; a missing food is not found", async () => {
  const fixture = newFixture();
  const id = await makeCategory(fixture, "Test Pasta");
  const first = await fixture.catalog.archiveFood(fixture.home, { id });
  fixture.advance(5000);
  expect(await fixture.catalog.archiveFood(fixture.home, { id })).toEqual(first);
  const missing = newId(FoodId);
  expect(await refusal(() => fixture.catalog.archiveFood(fixture.home, { id: missing }))).toEqual({ code: "food_not_found", food_id: missing });
});

test("a context without the permission is refused, for writes and for reads", async () => {
  const fixture = newFixture();
  const id = await makeCategory(fixture, "Test Pasta");
  const readOnly = contextFor(["catalog:read"]);
  expect(await refusal(() => fixture.catalog.createFood(readOnly, { kind: "category", id: newId(FoodId), name: "Test X", measure: "g" }))).toEqual({
    code: "permission_denied",
    permission: "catalog:write",
  });
  expect<string>((await fixture.catalog.getFood(readOnly, { id })).food.name).toBe("Test Pasta");
  const writeOnly = contextFor(["catalog:write"]);
  expect(await refusal(() => fixture.catalog.getFood(writeOnly, { id }))).toEqual({ code: "permission_denied", permission: "catalog:read" });
});


test("B10, D1: listFoods gives every food that is not archived, products and categories, by name", async () => {
  const fixture = newFixture();
  const rice = await makeProduct(fixture, "Test Rice");
  const gone = await makeProduct(fixture, "Test Old");
  await makeProduct(fixture, "Test Milk");
  await makeCategory(fixture, "Test Snacks");
  await fixture.catalog.archiveFood(fixture.home, { id: gone });
  const views = await fixture.catalog.listFoods(fixture.home);
  expect(namesOf(views)).toEqual(["Test Milk", "Test Rice", "Test Snacks"]);
  expect(views.map((view) => view.kind)).toEqual(["product", "product", "category"]);
  expect(idsOf(views)).toContain(rice);
  expect(await refusal(() => fixture.catalog.listFoods(contextFor(["catalog:write"])))).toEqual({ code: "permission_denied", permission: "catalog:read" });
});

test("B10, D13: several foods are read in one call, in the order asked, archived ones too, and an unknown ID is left out", async () => {
  const fixture = newFixture();
  const milk = await makeProduct(fixture, "Test Milk");
  const rice = await makeProduct(fixture, "Test Rice");
  const snacks = await makeCategory(fixture, "Test Snacks");
  await fixture.catalog.archiveFood(fixture.home, { id: rice });
  const unknown = newId(FoodId);

  const views = await fixture.catalog.getFoods(fixture.home, { ids: [rice, unknown, snacks, milk] });
  expect(idsOf(views)).toEqual([rice, snacks, milk]);
  expect(namesOf(views)).toEqual(["Test Rice", "Test Snacks", "Test Milk"]);
  expect(views.map((view) => view.kind)).toEqual(["product", "category", "product"]);
  expect(await fixture.catalog.getFoods(fixture.home, { ids: [] })).toEqual([]);
});

test("C2a: products are alike when they have the narrowest Open Food Facts category, and dishes and deleted ones don't count", async () => {
  const fixture = newFixture();
  const { catalog, home } = fixture;
  const vegetables = await makeCategory(fixture, "Test Vegetables");
  const [canned, fresh, gone] = [await makeProduct(fixture, "Test Canned Peas", [vegetables]), await makeProduct(fixture, "Test Fresh Peas"), await makeProduct(fixture, "Test Old Peas", [vegetables])];
  for (const [food_id, external_id, source_categories] of [
    [canned, "111", ["en:plant-foods", "en:canned-peas"]],
    [fresh, "222", ["en:plant-foods", "en:fresh-peas"]],
    [gone, "333", ["en:plant-foods", "en:canned-peas"]],
  ] as const) {
    await catalog.setExternalRef(home, { food_id, source: "open_food_facts", external_id, name_language: null, source_categories: [...source_categories] });
  }
  await catalog.archiveFood(home, { id: gone });
  const like = (source_categories: string[]) => catalog.likeProducts(home, { source_categories, category_ids: [vegetables] });
  expect(await like(["en:plant-foods", "en:canned-peas"])).toEqual({ alike: [canned], members: [{ food_id: canned, category_id: vegetables }] });
  // None has the narrowest, and a broader one they share doesn't count.
  expect((await like(["en:plant-foods", "en:frozen-peas"])).alike).toEqual([]);
  expect((await like(["en:drinks"])).alike).toEqual([]);
});
