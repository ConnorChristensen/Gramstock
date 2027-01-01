import { describe, expect, test } from "bun:test";
import type { TotalsInput } from "@gramstock/nutrition-contract/inputs";
import { LocalDate } from "@gramstock/shared/dates";
import { newId, PlanEntryId } from "@gramstock/shared/ids";
import type { FoodId, PersonId, RecipeId } from "@gramstock/shared/ids";
import { contextFor, newFixture, refusal, turnOn } from "./support.ts";
import type { Fixture } from "./support.ts";

const today = LocalDate.parse("2026-03-04");

async function setEnergy(fixture: Fixture, person: PersonId, energy: number, percents = { on_target_percent: 10, close_percent: 20 }) {
  const context = contextFor({ person });
  const { updated_at } = await fixture.nutrition.getSettings(context);
  await fixture.nutrition.setTargets(context, { targets: [{ code: "energy_kcal", amount: energy }], ...percents, expected_updated_at: updated_at });
}

async function values(fixture: Fixture, food_id: FoodId, energy: number) {
  await fixture.nutrition.setFoodValues(fixture.home, { food_id, values: [{ code: "energy_kcal", per_100: energy, source: "label" }], expected_updated_at: null });
}

const meal = (served: { food: FoodId } | { recipe: RecipeId }, grams: number) => ({
  entry_id: newId(PlanEntryId),
  served: "food" in served ? { kind: "food" as const, food_id: served.food } : { kind: "recipe" as const, recipe_id: served.recipe },
  grams,
});

const dayOf = (person_id: PersonId, meals: TotalsInput["days"][number]["meals"], date = today, skipped_share = 0, skipped_meals = 0) => ({ person_id, date, meals, skipped_share, skipped_meals });

describe("totals (F6)", () => {
  async function household() {
    const fixture = newFixture();
    await turnOn(fixture);
    const oats = fixture.world.food("Test oats");
    await values(fixture, oats, 400);
    return { ...fixture, oats, me: fixture.home.person };
  }

  test("returns each day's exact values and marks, and the week", async () => {
    const fixture = await household();
    const { nutrition, home, me, oats, world } = fixture;
    await setEnergy(fixture, me, 2000);
    const chocolate = world.food("Test chocolate", { kind: "category" });
    const bars = [world.food("Test bar 1"), world.food("Test bar 2")];
    world.put(chocolate, ...bars);
    await values(fixture, bars[0] ?? chocolate, 500);
    await values(fixture, bars[1] ?? chocolate, 600);
    const muesli = world.recipe("Test muesli", [[oats, 100], [chocolate, 100]]);

    const snack = meal({ food: chocolate }, 20);
    const breakfast = meal({ recipe: muesli.id }, 400);
    const result = await nutrition.totals(home, { days: [dayOf(me, [breakfast, snack])] });
    const [day] = result.days;
    expect(day?.values.energy_kcal).toEqual({ status: "known", range: { min: 1900, avg: 2010, max: 2120 } });
    expect(day?.values.protein.status).toBe("at_least");
    expect(day?.marks).toEqual({ energy_kcal: { status: "on", side: null, could_be: false } });
    expect(day?.causes.map((cause) => cause.entry_id)).toEqual([breakfast.entry_id, snack.entry_id]);
    const [week] = result.weeks;
    expect(week?.nutrients.energy_kcal).toMatchObject({ days: 1, target: 2000, could_be_over: true });
    expect(week?.ranged_by).toEqual([expect.objectContaining({ food_id: chocolate })]);
    expect(week?.estimated).toEqual([muesli.dish]);
    expect(result.reader).toEqual({ energy_unit: "kcal", on_target_percent: 10, close_percent: 20 });
  });

  test("marks two people by their own percentages, and leaves out anyone with nutrition off", async () => {
    const fixture = await household();
    const other = fixture.world.person("Test Two");
    const off = fixture.world.person("Test Three");
    await turnOn(fixture, contextFor({ person: other }));
    await setEnergy(fixture, fixture.me, 2000);
    await setEnergy(fixture, other, 2000, { on_target_percent: 30, close_percent: 40 });
    const meals = [meal({ food: fixture.oats }, 600)];
    const { days } = await fixture.nutrition.totals(fixture.home, { days: [dayOf(fixture.me, meals), dayOf(other, meals), dayOf(off, meals)] });
    expect(days.map((day) => day.marks.energy_kcal)).toEqual([
      { status: "close", side: "over", could_be: false },
      { status: "on", side: null, could_be: false },
    ]);
  });

  test("a changed percentage marks a past day again, while its target stays", async () => {
    const fixture = await household();
    await setEnergy(fixture, fixture.me, 2000);
    fixture.advance(86_400_000);
    await setEnergy(fixture, fixture.me, 1000);
    const ask = () => fixture.nutrition.totals(fixture.home, { days: [dayOf(fixture.me, [meal({ food: fixture.oats }, 600)])] });
    expect((await ask()).days[0]?.marks.energy_kcal).toMatchObject({ status: "close", side: "over" });
    await setEnergy(fixture, fixture.me, 1000, { on_target_percent: 30, close_percent: 40 });
    expect((await ask()).days[0]?.marks.energy_kcal).toMatchObject({ status: "on" });
  });

  test("lowers a day's targets for a skipped meal, and counts it in the week (F2a)", async () => {
    const fixture = await household();
    const { nutrition, home, me, oats } = fixture;
    await setEnergy(fixture, me, 2000);
    const tomorrow = LocalDate.parse("2026-03-05");
    // 2,000 of 2,000, and 1,400 with 30 % skipped.
    const days = [dayOf(me, [meal({ food: oats }, 500)]), dayOf(me, [meal({ food: oats }, 350)], tomorrow, 0.3, 1)];
    const result = await nutrition.totals(home, { days });
    expect(result.days.map((day) => day.marks.energy_kcal)).toEqual([
      { status: "on", side: null, could_be: false },
      { status: "on", side: null, could_be: false },
    ]);
    expect(result.weeks[0]?.skipped_meals).toBe(1);
    expect(result.weeks[0]?.nutrients.energy_kcal).toMatchObject({ days: 2, target: 3400, average_target: 1700, total: { avg: 3400 }, average: { avg: 1700 } });
    // 1,750 is a quarter over 1,400.
    const over = await nutrition.totals(home, { days: [dayOf(me, [meal({ food: oats }, 437.5)], today, 0.3, 1)] });
    expect(over.days[0]?.marks.energy_kcal).toEqual({ status: "off", side: "over", could_be: false });
  });

  test("a wholly skipped day has no marks, and skipped meals alone make no week", async () => {
    const fixture = await household();
    await setEnergy(fixture, fixture.me, 2000);
    const { days, weeks } = await fixture.nutrition.totals(fixture.home, { days: [dayOf(fixture.me, [], today, 1, 4)] });
    expect(days[0]?.marks).toEqual({});
    expect(weeks).toEqual([]);
  });

  test("a day with nothing planned has no mark, and nutrition off is refused (A4)", async () => {
    const fixture = await household();
    await setEnergy(fixture, fixture.me, 2000);
    const { days } = await fixture.nutrition.totals(fixture.home, { days: [dayOf(fixture.me, [])] });
    expect(days[0]?.marks).toEqual({});
    const stranger = contextFor({ person: fixture.world.person("Test Two") });
    expect((await refusal(() => fixture.nutrition.totals(stranger, { days: [] }))).code).toBe("nutrition_off");
  });
});
