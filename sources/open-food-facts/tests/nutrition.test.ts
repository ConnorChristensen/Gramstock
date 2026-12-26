// The nutrition a lookup suggests (B3, L11), from made-up values in the shape Open Food Facts' API v3.6 gives (read 2026-12-26).
import { expect, test } from "bun:test";
import { createOpenFoodFacts } from "../src/open-food-facts.ts";

type Fields = Record<string, unknown>;

const g = (value: number, unit = "g") => ({ value, unit });

function set(nutrients: Fields, over: Fields = {}) {
  return { source: "packaging", preparation: "as_sold", per: "100g", per_quantity: 100, per_unit: "g", nutrients, ...over };
}

async function suggestion(product: Fields) {
  const source = createOpenFoodFacts({
    baseUrl: "https://off.test",
    version: "1.2.3",
    sleep: () => Promise.resolve(),
    fetch: () =>
      Promise.resolve({
        status: 200,
        headers: { get: () => null },
        json: () => Promise.resolve({ status: "success", product: { code: "1", product_name: "Test oats", ...product } }),
      }),
  });
  const answer = await source.lookupBarcode("99999999", "en");
  if (answer.status !== "found") {
    throw new Error(answer.status);
  }
  return answer.product;
}

const serving = set(
  { "energy-kcal": g(80, "kcal"), carbohydrates: g(20), fiber: g(4), sodium: g(0.2) },
  { per: "serving", per_quantity: 40 },
);

test("a serving's values become per 100, sodium becomes salt, and a US label's carbohydrate loses its fibre", async () => {
  const { nutrition } = await suggestion({ countries_tags: ["en:united-states"], nutrition: { input_sets: [serving] } });
  expect(nutrition).toEqual({
    per: "g",
    values: [
      { code: "energy_kcal", per_100: 200 },
      { code: "carbohydrate", per_100: 40 },
      { code: "fibre", per_100: 10 },
      { code: "salt", per_100: 1.25 },
    ],
    carbohydrate_unclear: null,
  });
});

test.each([
  ["sold in the US and France", ["en:united-states", "en:france"]],
  ["sold in a country not listed", ["en:canada"]],
  ["with no country", []],
])("carbohydrate is left to check for a product %s", async (_, countries) => {
  const { nutrition } = await suggestion({ countries_tags: countries, nutrition: { input_sets: [serving] } });
  expect(nutrition?.carbohydrate_unclear).toBe(50);
  expect(nutrition?.values.map((value) => value.code)).not.toContain("carbohydrate");
});

test.each([
  ["sold only where labels leave fibre out", ["en:france", "en:united-kingdom", "en:australia"], 20, 4],
  ["without fibre, wherever it is sold", ["en:canada"], 20, 0],
])("carbohydrate is taken as given for a product %s", async (_, countries, carbohydrates, fiber) => {
  const { nutrition } = await suggestion({ countries_tags: countries, nutrition: { input_sets: [set({ carbohydrates: g(carbohydrates), fiber: g(fiber) })] } });
  expect(nutrition?.values).toContainEqual({ code: "carbohydrate", per_100: 20 });
  expect(nutrition?.carbohydrate_unclear).toBeNull();
});

test("a US label without fibre leaves carbohydrate to check", async () => {
  const { nutrition } = await suggestion({ countries_tags: ["en:united-states"], nutrition: { input_sets: [set({ carbohydrates: g(20) })] } });
  expect(nutrition).toEqual({ per: "g", values: [], carbohydrate_unclear: 20 });
});

test("estimates and the prepared product are never used", async () => {
  const input_sets = [set({ fat: g(1) }, { source: "estimate" }), set({ fat: g(2) }, { preparation: "prepared" })];
  expect((await suggestion({ nutrition: { input_sets, aggregated_set: { nutrients: { fat: g(3) } } } })).nutrition).toBeNull();
});

test("a drink's values come from its ml set, and a set with none of the nutrients is passed over", async () => {
  const input_sets = [set({ fat: g(1) }), set({ "nova-group": g(1, "") }, { per_unit: "ml" }), set({ fat: g(20), proteins: g(500, "mg") }, { per_unit: "ml", per_quantity: 1000 })];
  const { nutrition } = await suggestion({ product_quantity: 330, product_quantity_unit: "ml", nutrition: { input_sets } });
  expect(nutrition).toEqual({ per: "ml", values: [{ code: "protein", per_100: 0.05 }, { code: "fat", per_100: 2 }], carbohydrate_unclear: null });
});

test("kilojoules alone become kcal; a value with a modifier or in another unit is left out", async () => {
  const input_sets = [set({ "energy-kj": g(418.4, "kJ"), sugars: { value: 0.5, unit: "g", modifier: "<" }, fat: g(3, "% vol"), proteins: { unit: "g", value_computed: 4 } })];
  expect((await suggestion({ nutrition: { input_sets } })).nutrition?.values).toEqual([{ code: "energy_kcal", per_100: 100 }]);
});

test.each([["a string", "x"], ["no sets", {}], ["a broken set", { input_sets: [{ source: 1 }, null] }]])(
  "nutrition that is %s is dropped, and the rest of the suggestion stays",
  async (_, nutrition) => {
    expect(await suggestion({ brands: "Testco", nutrition })).toMatchObject({ name: "Test oats", brand: "Testco", nutrition: null });
  },
);
