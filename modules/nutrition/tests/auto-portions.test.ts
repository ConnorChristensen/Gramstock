import { describe, expect, test } from "bun:test";
import { LocalDate } from "@gramstock/shared/dates";
import { newId, PlanEntryId } from "@gramstock/shared/ids";
import { contextFor, newFixture, turnOn } from "./support.ts";

const date = LocalDate.parse("2026-03-04");

describe("autoPortions", () => {
  async function household() {
    const fixture = newFixture();
    await turnOn(fixture);
    const oats = fixture.world.food("Test oats");
    await fixture.nutrition.setFoodValues(fixture.home, { food_id: oats, values: [{ code: "energy_kcal", per_100: 400, source: "label" }], expected_updated_at: null });
    const { updated_at } = await fixture.nutrition.getSettings(fixture.home);
    await fixture.nutrition.setTargets(fixture.home, { targets: [{ code: "energy_kcal", amount: 2000 }], on_target_percent: 10, close_percent: 20, expected_updated_at: updated_at });
    return { ...fixture, oats, me: fixture.home.person };
  }

  test("sizes a recipe, a food and a bowl not yet saved", async () => {
    const { nutrition, world, oats, me } = await household();
    const porridge = world.recipe("Test porridge", [[oats, 100]], { finished: 400 });
    const [cooking, snack, bowl] = [newId(PlanEntryId), newId(PlanEntryId), newId(PlanEntryId)];
    const day = (meals: Parameters<typeof nutrition.autoPortions>[1]["days"][number]["meals"]) => nutrition.autoPortions(contextFor(), { days: [{ person_id: me, date, meals }] });
    // 100 kcal per 100 g of porridge; the snack gives 400 of the 2,000.
    expect((await day([{ entry_id: cooking, served: { kind: "recipe", recipe_id: porridge.id }, grams: 0, fixed: false }, { entry_id: snack, served: { kind: "food", food_id: oats }, grams: 100, fixed: true }])).days[0]).toEqual({
      status: "balanced", person_id: me, date, portions: [{ entry_id: cooking, grams: 1600 }],
    });
    expect((await day([{ entry_id: bowl, served: { kind: "lines", lines: [{ food_id: oats, amount: 100 }], finished_g: 100 }, grams: 0, fixed: false }])).days[0]).toEqual({
      status: "balanced", person_id: me, date, portions: [{ entry_id: bowl, grams: 500 }],
    });
  });

  test("names what a meal lacks, and says nothing is wanted of someone with nutrition off", async () => {
    const { nutrition, world, me } = await household();
    const pesto = world.food("Test pesto");
    const entry_id = newId(PlanEntryId);
    const other = world.person("Test Two");
    const meals = [{ entry_id, served: { kind: "food" as const, food_id: pesto }, grams: 0, fixed: false }];
    const { days } = await nutrition.autoPortions(contextFor(), { days: [{ person_id: me, date, meals }, { person_id: other, date, meals }] });
    expect(days).toEqual([
      { status: "unknown_value", person_id: me, date, lacking: [{ entry_id, codes: ["energy_kcal"], missing: [pesto] }] },
      { status: "no_energy_target", person_id: other, date },
    ]);
  });
});
