// The host as a whole, over HTTP: the real catalog under the real stock, both on a SQLite file. A household's
// whole flow (create a food, add, open, freeze, scan out), what the HTTP layer adds (statuses, query-string
// coercion, 500 for a bug), the event feed, the registry, household isolation and restart.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { FoodId, MovementId, newId, PackageId, RecipeId, RecipeIngredientId, RecipeStepId, RecipeTemplateId, RecipeTemplatePartId, ShoppingEntryId } from "@gramstock/shared/ids";
import { createApp } from "../src/app.ts";
import { loadConfig } from "../src/config.ts";
import { createHost, serveHost } from "../src/main.ts";

let folder = "";
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "gramstock-host-"));
});
afterEach(() => {
  rmSync(folder, { recursive: true, force: true });
});

const configFor = (name = "host.sqlite") => loadConfig({ GRAMSTOCK_DEV_MODE: "1", DATABASE_URL: `file:${join(folder, name)}`, GRAMSTOCK_DEV_TIME_ZONE: "Europe/London" });

/** Sends JSON to the app and returns the status and the parsed body. */
async function call(app: { request: (path: string, init?: RequestInit) => Response | Promise<Response> }, method: string, path: string, body?: unknown) {
  const response = await app.request(path, {
    method,
    headers: body === undefined ? {} : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  const json: unknown = text === "" ? null : JSON.parse(text);
  return { status: response.status, json };
}

const Package = z.object({ id: PackageId, opened_at: z.string().nullable(), frozen: z.boolean(), date: z.string().nullable(), remaining: z.number() });
const Packages = z.array(Package);
const Available = z.object({ status: z.string(), amount: z.number().optional(), packages: z.number().optional() });
const Events = z.array(z.object({ id: z.string(), type: z.string(), source: z.string() }));
const Code = z.object({ defined: z.boolean(), code: z.string(), status: z.number(), data: z.object({ code: z.string() }).loose().optional() });

/** Creates a milk product with its date type and shelf lives, returning its ID. */
async function createMilk(app: Awaited<ReturnType<typeof createHost>>["app"]) {
  const id = newId(FoodId);
  expect((await call(app, "POST", "/catalog/foods", { kind: "product", id, name: "Milk 1 L", measure: "ml", package_size: 1000 })).status).toBe(200);
  const shelfLife = await call(app, "PUT", `/stock/foods/${id}/shelf-life`, { expected_updated_at: null, pick: { kind: "own", values: { date_type: "best_before", opened: { amount: 4, unit: "day" }, frozen: { amount: 90, unit: "day" }, thawed: { amount: 2, unit: "day" } } } });
  expect(shelfLife.status).toBe(200);
  return id;
}

test("D18: saving a corrected package size changes the sealed packages at once", async () => {
  const { app } = await createHost(configFor());
  const milk = await createMilk(app);
  const id = newId(PackageId);
  expect((await call(app, "POST", "/stock/packages", { ids: [id], product_id: milk, date: "2027-01-15" })).status).toBe(200);
  const food = z.object({ food: z.object({ updated_at: z.string() }) }).parse((await call(app, "GET", `/catalog/foods/${milk}`)).json);
  expect((await call(app, "PATCH", `/catalog/foods/${milk}`, { expected_updated_at: food.food.updated_at, package_size: 1500 })).status).toBe(200);
  expect(Available.parse((await call(app, "GET", `/stock/foods/${milk}/available`)).json)).toMatchObject({ amount: 1500, packages: 1 });
});

test("the shopping list: mounted, in the event feed, and without foods that are never stocked (B9a)", async () => {
  const { app } = await createHost(configFor());
  const milk = await createMilk(app);
  const id = newId(ShoppingEntryId);
  expect((await call(app, "POST", "/shopping/entries", { id, food_id: milk, amount: 600 })).status).toBe(200);
  expect((await call(app, "POST", `/shopping/entries/${id}/tick`)).status).toBe(200);
  expect(z.array(z.object({ id: z.string(), amount: z.number(), checked_at: z.string() })).parse((await call(app, "GET", "/shopping/entries")).json)).toMatchObject([{ id, amount: 600 }]);
  expect(Events.parse((await call(app, "GET", "/events")).json).filter((event) => event.source === "shopping")).toHaveLength(2);

  const water = newId(FoodId);
  expect((await call(app, "POST", "/catalog/foods", { kind: "product", id: water, name: "Tap water", measure: "ml" })).status).toBe(200);
  expect((await call(app, "PUT", `/stock/foods/${water}/not-stocked`, { not_stocked: true })).status).toBe(200);
  const refused = Code.parse((await call(app, "POST", "/shopping/entries", { id: newId(ShoppingEntryId), food_id: water })).json);
  expect(refused).toMatchObject({ status: 422, data: { code: "food_not_stocked" } });
});

test("a household's whole flow: create a food, add, open, freeze, scan out", async () => {
  const { app } = await createHost(configFor());
  const milk = await createMilk(app);
  const [first, second] = [newId(PackageId), newId(PackageId)];

  const added = await call(app, "POST", "/stock/packages", { ids: [first, second], product_id: milk, date: "2027-01-15" });
  expect(added.status).toBe(200);
  expect(Packages.parse(added.json).map((p) => p.remaining)).toEqual([1000, 1000]);

  const opened = Package.parse((await call(app, "POST", `/stock/packages/${first}/open`, { movement_id: newId(MovementId) })).json);
  expect(opened.opened_at).not.toBeNull();
  // Opening shortens the date to the opened shelf life (4 days from now), not the printed one.
  expect(opened.date).not.toBe("2027-01-15");

  const frozen = Package.parse((await call(app, "POST", `/stock/packages/${second}/freeze`, { movement_id: newId(MovementId) })).json);
  expect(frozen.frozen).toBe(true);

  expect(Available.parse((await call(app, "GET", `/stock/foods/${milk}/available`)).json)).toMatchObject({ status: "stocked", amount: 2000, packages: 2 });

  // Scanning out takes the opened one first.
  const out = Package.parse((await call(app, "POST", "/stock/scan-out", { movement_id: newId(MovementId), product_id: milk })).json);
  expect(out.id).toBe(first);
  const left = Packages.parse((await call(app, "GET", `/stock/packages?product_id=${milk}`)).json);
  expect(left.map((p) => p.id)).toEqual([second]);
  expect(Available.parse((await call(app, "GET", `/stock/foods/${milk}/available`)).json)).toMatchObject({ amount: 1000, packages: 1 });
});

test("query strings are read as the numbers and booleans the contract says", async () => {
  const { app } = await createHost(configFor());
  const milk = await createMilk(app);
  const only = newId(PackageId);
  await call(app, "POST", "/stock/packages", { ids: [only], product_id: milk, date: "2027-01-15" });
  await call(app, "POST", "/stock/scan-out", { movement_id: newId(MovementId), product_id: milk });

  expect(Packages.parse((await call(app, "GET", `/stock/packages?product_id=${milk}`)).json)).toEqual([]);
  expect(Packages.parse((await call(app, "GET", `/stock/packages?product_id=${milk}&include_removed=true`)).json).map((p) => p.id)).toEqual([only]);
  const expiring = await call(app, "GET", "/stock/expiring?within_days=7");
  expect(expiring.status).toBe(200);
  const events = await call(app, "GET", "/events?limit=2");
  expect(Events.parse(events.json)).toHaveLength(2);
});

test("a refusal has its status and a code with typed parameters, never a sentence", async () => {
  const { app } = await createHost(configFor());
  const unknown = Code.parse((await call(app, "GET", `/catalog/foods/${newId(FoodId)}`)).json);
  expect(unknown).toMatchObject({ defined: true, code: "NOT_FOUND", status: 404, data: { code: "food_not_found" } });

  const invalid = await call(app, "POST", "/catalog/foods", { kind: "category", id: "not-an-id", name: "", measure: "g" });
  expect(invalid.status).toBe(400);
  expect(Code.parse(invalid.json).data).toMatchObject({ code: "invalid_input", field: "id" });

  const food = await createMilk(app);
  const noPackage = await call(app, "POST", "/stock/scan-out", { movement_id: newId(MovementId), product_id: food });
  expect(noPackage.status).toBe(422);
  expect(Code.parse(noPackage.json).data?.code).toBe("no_package_to_remove");

  const missing = await call(app, "POST", `/stock/packages/${newId(PackageId)}/open`, { movement_id: newId(MovementId) });
  expect(missing.status).toBe(404);
  expect((await call(app, "GET", "/nowhere")).status).toBe(404);
  expect((await call(app, "GET", "/stock/nowhere")).status).toBe(404);
});

test("a bug is a 500 that says nothing of what went wrong", async () => {
  const host = await createHost(configFor());
  const broken = createApp({ ...host, contextOf: () => Promise.reject(new Error("secret detail")) });
  const silence = console.error;
  console.error = () => undefined;
  try {
    const { status, json } = await call(broken, "GET", "/stock/expiring?within_days=7");
    expect(status).toBe(500);
    expect(JSON.stringify(json)).not.toContain("secret");
  } finally {
    console.error = silence;
  }
});

test("the event feed lists both modules' changes in order, after an event, and tells them apart", async () => {
  const { app } = await createHost(configFor());
  const milk = await createMilk(app);
  await call(app, "POST", "/stock/packages", { ids: [newId(PackageId)], product_id: milk, date: "2027-01-15" });
  const all = Events.parse((await call(app, "GET", "/events")).json);
  expect(all.map((event) => event.type)).toContain("catalog.food.created");
  expect(all.map((event) => event.type)).toContain("stock.package.changed");
  expect(all.map((event) => event.id)).toEqual(all.map((event) => event.id).toSorted());
  const [firstEvent] = all;
  const after = Events.parse((await call(app, "GET", `/events?after=${firstEvent?.id ?? ""}`)).json);
  expect(after).toHaveLength(all.length - 1);
  expect((await call(app, "GET", "/events?limit=0")).status).toBe(400);
  expect((await call(app, "GET", "/events?after=nope")).status).toBe(400);
});

test("the registry lists the modules, at the contract version and migrations they run", async () => {
  const { app } = await createHost(configFor());
  const modules = z.array(z.object({ module: z.string(), contract_version: z.string(), schema_version: z.number() })).parse((await call(app, "GET", "/modules")).json);
  expect(modules).toEqual([
    { module: "ai", contract_version: "0.3.0", schema_version: 1 },
    { module: "catalog", contract_version: "0.18.0", schema_version: 11 },
    { module: "identity", contract_version: "0.2.0", schema_version: 2 },
    { module: "nutrition", contract_version: "0.18.0", schema_version: 12 },
    { module: "planner", contract_version: "0.21.0", schema_version: 4 },
    { module: "recipes", contract_version: "0.34.0", schema_version: 19 },
    { module: "shopping", contract_version: "0.1.0", schema_version: 1 },
    { module: "stock", contract_version: "0.20.0", schema_version: 11 },
  ]);
});

test("restarting keeps the data and the registry, over a real socket", async () => {
  const config = configFor();
  const first = await createHost(config);
  const server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: first.app.fetch });
  const milk = newId(FoodId);
  const created = await fetch(`http://127.0.0.1:${String(server.port)}/catalog/foods`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ kind: "product", id: milk, name: "Milk", measure: "ml", package_size: 1000 }),
  });
  expect(created.status).toBe(200);
  await server.stop(true);
  first.db.$client.close();

  // A second start on the same file: migrating again changes nothing, and the food is still there.
  const second = await createHost(config);
  expect((await call(second.app, "GET", `/catalog/foods/${milk}`)).status).toBe(200);
  expect(Events.parse((await call(second.app, "GET", "/events")).json).map((event) => event.type)).toEqual(["identity.household.created", "identity.person.created", "planner.settings.changed", "catalog.food.created", "catalog.food.created", "catalog.food.created"]);
  expect(z.array(z.object({ module: z.string() })).parse((await call(second.app, "GET", "/modules")).json)).toHaveLength(8);
});

test("a recipe over HTTP: its dish is in the food list and only the recipe renames it", async () => {
  const { app } = await createHost(configFor());
  const rice = newId(FoodId);
  await call(app, "POST", "/catalog/foods", { kind: "product", id: rice, name: "Test Rice", measure: "g", package_size: 500 });
  const [id, dish, step] = [newId(RecipeId), newId(FoodId), newId(RecipeStepId)];
  const input = {
    id,
    output_food_id: dish,
    name: "Test Chili",
    type: "main",
    steps: [{ id: step, text: "Simmer" }],
    ingredients: [{ id: newId(RecipeIngredientId), step_id: step, food_id: rice, amount: 400.5 }],
  };
  const Recipe = z.object({ recipe: z.object({ name: z.string(), updated_at: z.string() }), finished: z.object({ weight_g: z.number(), estimated: z.boolean() }) });

  const made = await call(app, "POST", "/recipes", input);
  expect(made.status).toBe(200);
  expect(Recipe.parse(made.json).finished).toEqual({ weight_g: 400.5, estimated: true });
  expect((await call(app, "GET", `/recipes/${id}`)).json).toEqual(made.json);
  expect(z.array(z.unknown()).parse((await call(app, "GET", "/recipes")).json)).toHaveLength(1);
  expect((await call(app, "GET", `/recipes/by-food/${dish}`)).status).toBe(200);
  const scaled = await call(app, "GET", `/recipes/${id}/scaled?target_g=801`);
  expect(scaled.json).toMatchObject({ target_g: 801, ingredients: [{ amount: 801 }] });

  // The ordinary catalog operations leave the dish alone.
  const food = z.object({ food: z.object({ updated_at: z.string() }) }).parse((await call(app, "GET", `/catalog/foods/${dish}`)).json).food;
  const rename = await call(app, "PATCH", `/catalog/foods/${dish}`, { expected_updated_at: food.updated_at, name: "Test Other" });
  expect(Code.parse(rename.json).data?.code).toBe("food_is_dish");
  expect((await call(app, "POST", `/catalog/foods/${dish}/archive`)).status).toBe(422);

  const saved = await call(app, "PUT", `/recipes/${id}`, { ...input, expected_updated_at: Recipe.parse(made.json).recipe.updated_at, name: "Test Chili 2" });
  expect(saved.status).toBe(200);
  expect((await call(app, "GET", `/catalog/foods/${dish}`)).json).toMatchObject({ food: { name: "Test Chili 2" }, product: { prepared: true } });

  const missing = await call(app, "GET", `/recipes/${newId(RecipeId)}`);
  expect(Code.parse(missing.json)).toMatchObject({ status: 404, data: { code: "recipe_not_found" } });
  expect((await call(app, "POST", `/recipes/${id}/archive`)).status).toBe(200);
  expect((await call(app, "GET", "/recipes")).json).toEqual([]);
  expect((await call(app, "GET", `/catalog/foods/${dish}`)).json).not.toMatchObject({ food: { archived_at: null } });
  expect(Events.parse((await call(app, "GET", "/events")).json).filter((event) => event.source === "recipes")).toHaveLength(3);
  expect(Events.parse((await call(app, "GET", "/recipes/events")).json)).toHaveLength(3);
});

test("a template over HTTP, on the real catalog: made, saved, a food of it deleted, and deleted", async () => {
  const { app } = await createHost(configFor());
  const [rices, basmati, soy, eggs] = [newId(FoodId), newId(FoodId), newId(FoodId), newId(FoodId)];
  await call(app, "POST", "/catalog/foods", { kind: "category", id: rices, name: "Test Rices", measure: "g" });
  await call(app, "POST", "/catalog/foods", { kind: "category", id: basmati, name: "Test Basmati", measure: "g" });
  await call(app, "POST", "/catalog/foods", { kind: "product", id: soy, name: "Test Soy Sauce", measure: "ml", package_size: 150 });
  await call(app, "POST", "/catalog/foods", { kind: "product", id: eggs, name: "Test Eggs", measure: "g", package_size: 360 });
  await call(app, "PUT", `/catalog/categories/${rices}/members/${basmati}`);
  const id = newId(RecipeTemplateId);
  const rice = { id: newId(RecipeTemplatePartId), name: "Rice", min_count: 1, max_count: 1, rows: [{ food_id: rices, amount_each: 80, ticked: [basmati] }] };
  const garnish = { id: newId(RecipeTemplatePartId), name: "Garnish", min_count: 0, max_count: 1, rows: [{ food_id: soy, amount_each: 5 }, { food_id: eggs, amount_each: 60 }] };
  const input = { id, name: "Test Rice Bowl", type: "main", parts: [rice, garnish] };
  const Template = z.object({ template: z.object({ updated_at: z.string() }) });

  const made = await call(app, "POST", "/recipes/templates", input);
  expect(made.status).toBe(200);
  expect(made.json).toMatchObject({ template: { name: "Test Rice Bowl" }, parts: [{ name: "Rice", rows: [{ food_id: rices, amount_each: 80, ticked: [basmati] }] }, { name: "Garnish" }], deleted_food_ids: [] });
  expect((await call(app, "GET", `/recipes/templates/${id}`)).json).toEqual(made.json);
  expect((await call(app, "GET", "/recipes/templates")).json).toEqual([made.json]);
  expect((await call(app, "GET", "/recipes")).json).toEqual([]);

  const saved = await call(app, "PUT", `/recipes/templates/${id}`, { ...input, expected_updated_at: Template.parse(made.json).template.updated_at, name: "Test Bowl" });
  expect(saved.json).toMatchObject({ template: { name: "Test Bowl" } });
  const stale = await call(app, "PUT", `/recipes/templates/${id}`, { ...input, expected_updated_at: Template.parse(made.json).template.updated_at, name: "Test Other" });
  expect(Code.parse(stale.json)).toMatchObject({ status: 409, data: { code: "template_changed_since_read" } });
  const none = await call(app, "POST", "/recipes/templates", { ...input, id: newId(RecipeTemplateId), parts: [] });
  expect(Code.parse(none.json)).toMatchObject({ status: 422, data: { code: "no_parts" } });
  const unknownField = await call(app, "POST", "/recipes/templates", { ...input, id: newId(RecipeTemplateId), parts: [{ ...garnish, amount_each: 5 }] });
  expect(Code.parse(unknownField.json)).toMatchObject({ status: 400, data: { code: "invalid_input" } });
  expect((await call(app, "GET", `/recipes/templates/${newId(RecipeTemplateId)}`)).status).toBe(404);

  expect((await call(app, "POST", `/catalog/foods/${eggs}/archive`)).status).toBe(200);
  expect((await call(app, "GET", `/recipes/templates/${id}`)).json).toMatchObject({ deleted_food_ids: [eggs] });
  expect((await call(app, "POST", `/recipes/templates/${id}/archive`)).status).toBe(200);
  expect((await call(app, "GET", "/recipes/templates")).json).toEqual([]);
  expect(Events.parse((await call(app, "GET", "/events")).json).filter((event) => event.type === "recipes.template.changed")).toHaveLength(3);
});

test("a loop made by a later change to a category is named over HTTP", async () => {
  const { app } = await createHost(configFor());
  const sauces = newId(FoodId);
  await call(app, "POST", "/catalog/foods", { kind: "category", id: sauces, name: "Test Sauces", measure: "g" });
  const [id, dish, step] = [newId(RecipeId), newId(FoodId), newId(RecipeStepId)];
  const made = await call(app, "POST", "/recipes", { id, output_food_id: dish, name: "Test Sauce", type: "main", steps: [{ id: step, text: "Stir" }], ingredients: [{ id: newId(RecipeIngredientId), step_id: step, food_id: sauces, amount: 100 }] });
  expect(made.json).toMatchObject({ loop: null });
  expect((await call(app, "PUT", `/catalog/categories/${sauces}/members/${dish}`)).status).toBe(200);
  expect((await call(app, "GET", `/recipes/${id}`)).json).toMatchObject({ loop: [{ recipe_id: id, food_id: sauces }] });
});

test("a barcode lookup asks the source in the person's language and answers with what it found", async () => {
  const asked: { barcode: string; language: string }[] = [];
  const host = await createHost(configFor(), undefined, {
    lookupBarcode: (barcode, language) => {
      asked.push({ barcode, language });
      return Promise.resolve(barcode === "11111111" ? { status: "found", product: { barcode, name: "Test Milk 1 L", name_language: language, brand: null, measure: "ml", package_size: 1000, category_tags: [], nutrition: null } } : { status: "not_found" });
    },
  });
  const found = await call(host.app, "GET", "/lookup/barcode/11111111");
  expect(found).toEqual({ status: 200, json: { status: "found", product: { barcode: "11111111", name: "Test Milk 1 L", name_language: "en", brand: null, measure: "ml", package_size: 1000, category_tags: [], nutrition: null } } });
  expect(await call(host.app, "GET", "/lookup/barcode/22222222")).toEqual({ status: 200, json: { status: "not_found" } });
  // The development person's language is en-US: the source gets the language code, never the household or the person.
  expect(asked).toEqual([{ barcode: "11111111", language: "en" }, { barcode: "22222222", language: "en" }]);
});

test("a food search answers from the local USDA database, and says when there is none (B4)", async () => {
  const { app } = await createHost({ ...configFor(), usdaDatabasePath: "/nowhere/usda.sqlite" });
  expect(await call(app, "GET", "/lookup/foods?q=banana")).toEqual({ status: 200, json: { status: "unavailable", reason: "not_downloaded" } });
});

test("E8: what is in stock decides what can be cooked, over HTTP", async () => {
  const { app } = await createHost(configFor());
  const [beans, rice, kidney] = [newId(FoodId), newId(FoodId), newId(FoodId)];
  await call(app, "POST", "/catalog/foods", { kind: "category", id: beans, name: "Test Beans", measure: "g" });
  await call(app, "POST", "/catalog/foods", { kind: "product", id: rice, name: "Test Rice", measure: "g", package_size: 500 });
  await call(app, "POST", "/catalog/foods", { kind: "product", id: kidney, name: "Test Kidney", measure: "g", package_size: 400 });
  await call(app, "PUT", `/catalog/categories/${beans}/members/${kidney}`);
  const [id, step] = [newId(RecipeId), newId(RecipeStepId)];
  const line = (food: FoodId, amount: number) => ({ id: newId(RecipeIngredientId), step_id: step, food_id: food, amount });
  await call(app, "POST", "/recipes", { id, output_food_id: newId(FoodId), name: "Test Bowl", type: "main", steps: [{ id: step, text: "Mix" }], ingredients: [line(rice, 200), line(beans, 300)] });
  await call(app, "PUT", `/stock/foods/${kidney}/shelf-life`, { expected_updated_at: null, pick: { kind: "ask", date_type: "best_before" } });
  expect((await call(app, "POST", "/stock/packages", { ids: [newId(PackageId)], product_id: kidney, date: "2030-01-01" })).status).toBe(200);

  expect((await call(app, "GET", "/recipes/cookable")).json).toEqual({ recipes: [{ recipe_id: id, missing: [rice] }], templates: [] });
  expect((await call(app, "GET", `/recipes/${id}/stock?target_g=1000`)).json).toMatchObject({
    missing: [rice, beans],
    lines: [
      { status: "stocked", in_stock: 0, need: 400, have: 0 },
      { status: "stocked", in_stock: 400, need: 600, have: 400 },
    ],
  });
  expect((await call(app, "PUT", `/stock/foods/${rice}/not-stocked`, { not_stocked: true })).status).toBe(200);
  expect((await call(app, "GET", `/recipes/${id}/stock`)).json).toMatchObject({ missing: [], lines: [{ status: "not_stocked" }, { have: 300 }] });
});

test("what stock has for a template, over HTTP: the multiplier is read from the address, and an expired package doesn't count", async () => {
  const { app } = await createHost(configFor());
  const [rice, id, part] = [newId(FoodId), newId(RecipeTemplateId), newId(RecipeTemplatePartId)];
  await call(app, "POST", "/catalog/foods", { kind: "product", id: rice, name: "Test Rice", measure: "g", package_size: 100 });
  await call(app, "PUT", `/stock/foods/${rice}/shelf-life`, { expected_updated_at: null, pick: { kind: "ask", date_type: "use_by" } });
  for (const date of ["2020-01-15", "2099-01-15"]) {
    expect((await call(app, "POST", "/stock/packages", { ids: [newId(PackageId)], product_id: rice, date })).status).toBe(200);
  }
  expect((await call(app, "POST", "/recipes/templates", { id, name: "Test Bowl", type: "main", parts: [{ id: part, name: "Rice", min_count: 1, max_count: 1, rows: [{ food_id: rice, amount_each: 80 }] }] })).status).toBe(200);

  const once = await call(app, "GET", `/recipes/templates/${id}/stock`);
  const food = { food_id: rice, need: 80, in_stock: 100, frozen: 0, relies_on: "fresh", date: "2099-01-15", past: null, missing: [], expired: { amount: 100, date: "2020-01-15" } };
  expect(once).toMatchObject({ status: 200, json: { template_id: id, missing: [], parts: [{ id: part, foods: [food] }] } });
  expect((await call(app, "GET", "/recipes/cookable")).json).toMatchObject({ templates: [{ template_id: id, missing: [] }] });
  const more = await call(app, "GET", `/recipes/templates/${id}/stock?times=1.5`);
  expect(more.json).toMatchObject({ template_id: id, missing: [part], parts: [{ id: part, foods: [{ ...food, need: 120, relies_on: null, missing: [rice] }] }] });
  expect(Code.parse((await call(app, "GET", `/recipes/templates/${id}/stock?times=0`)).json)).toMatchObject({ status: 400, data: { code: "invalid_input", field: "times" } });
});

test("K: AI is off until an organiser turns it on, and the settings name who answers", async () => {
  const { app } = await createHost(configFor(), undefined, undefined, undefined, undefined, { name: "test", model: "test-model", readRecipe: () => Promise.resolve({ recipe: null, usage: { input_tokens: 0, output_tokens: 0 } }) });
  expect((await call(app, "GET", "/ai/settings")).json).toEqual({ enabled: false, provider: { name: "test", model: "test-model" }, updated_at: null });
  expect((await call(app, "PUT", "/ai/settings", { enabled: true, expected_updated_at: null })).status).toBe(200);
  expect((await call(app, "GET", "/ai/settings")).json).toMatchObject({ enabled: true });
});

test("K7: a browser that stops waiting for a recipe stops the call to the provider", async () => {
  const called = Promise.withResolvers<boolean>();
  const stopped = Promise.withResolvers<boolean>();
  const { app } = await createHost(configFor(), undefined, undefined, undefined, undefined, {
    name: "test",
    model: "test-model",
    readRecipe: (_, signal) => {
      signal?.addEventListener("abort", () => {
        stopped.resolve(true);
      });
      called.resolve(true);
      return new Promise(() => {});
    },
  });
  await call(app, "PUT", "/ai/settings", { enabled: true, expected_updated_at: null });
  const server = serveHost(app, "127.0.0.1", 0);
  try {
    const stop = new AbortController();
    const asked = fetch(new URL("/ai/recipe-imports", server.url), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: "Test" }), signal: stop.signal }).catch(() => null);
    await called.promise;
    // A connection closed in the same instant the handler starts goes unnoticed.
    await Bun.sleep(100);
    stop.abort();
    expect(await stopped.promise).toBe(true);
    await asked;
  } finally {
    await server.stop(true);
  }
});
