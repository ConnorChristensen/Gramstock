import { describe, expect, test } from "bun:test";
import type { AutoPortionsInput } from "@gramstock/nutrition-contract/inputs";
import type { NutritionForPlanner } from "@gramstock/planner-contract/ports";
import { CookId, newId, PersonId, PlanEntryId } from "@gramstock/shared/ids";
import type { FoodId } from "@gramstock/shared/ids";
import { add, contextFor, day, mealOf, newFixture, week } from "./support.ts";
import type { Fixture } from "./support.ts";

/**
 * Nutrition as the planner sees it: everyone in `tracking` has a target, and every meal left open comes to `size`
 * grams, unless `lacking` names a food, which then lacks protein in every day's first meal.
 */
function fakeNutrition() {
  const state: { tracking: PersonId[]; size: number; lacking: FoodId | null; asked: AutoPortionsInput[] } = { tracking: [], size: 700, lacking: null, asked: [] };
  const port: NutritionForPlanner = {
    listTracking: () => Promise.resolve({ person_ids: state.tracking }),
    totals: () => Promise.resolve({ reader: { energy_unit: "kcal", on_target_percent: 10, close_percent: 20 }, days: [], weeks: [], not_saved: [], names: [] }),
    autoPortions: (_context, input) => {
      state.asked.push(input);
      return Promise.resolve({
        days: input.days.map((asked) => {
          const { meals } = asked;
          const person_id = PersonId.parse(asked.person_id);
          const date = day(asked.date);
          const [first] = meals;
          if (!state.tracking.includes(person_id)) {
            return { status: "no_energy_target" as const, person_id, date };
          }
          if (state.lacking !== null && first !== undefined) {
            return { status: "unknown_value" as const, person_id, date, lacking: [{ entry_id: PlanEntryId.parse(first.entry_id), codes: ["protein" as const], missing: [state.lacking] }] };
          }
          return { status: "balanced" as const, person_id, date, portions: meals.filter((meal) => !meal.fixed).map((meal) => ({ entry_id: PlanEntryId.parse(meal.entry_id), grams: state.size })) };
        }),
      });
    },
  };
  return { port, state };
}

const auto = (person_id: PersonId, grams = 100) => ({ person_id, grams, origin: "auto" as const });
const grams = async (fixture: Fixture, id: PlanEntryId, date: string | null = null) => (await mealOf(fixture, id, date)).portions.map((row) => [Number(row.grams), row.origin]);

async function household() {
  const { port, state } = fakeNutrition();
  const fixture = await newFixture(undefined, { nutrition: port });
  const me = fixture.world.person("Test One");
  const home = contextFor({ person: me });
  state.tracking.push(me);
  return { ...fixture, home, me, state, port, recipe: fixture.world.recipe("Test chili") };
}

describe("automatic portions on the plan (F3)", () => {
  test("are worked out when the plan is read, and typed ones stay", async () => {
    const fixture = await household();
    const { me, recipe, state, world } = fixture;
    const other = world.person("Test Two");
    const meal = await add(fixture, "2026-03-05", 2, { kind: "cook", recipe_id: recipe }, [auto(me), { person_id: other, grams: 250, origin: "manual" }]);
    expect(await grams(fixture, meal)).toEqual([[700_000, "auto"], [250_000, "manual"]]);
    // The batch grows with its portions (F4).
    expect(Number((await mealOf(fixture, meal)).batch_g)).toBe(950_000);
    expect(world.checked[0]?.what).toEqual({ kind: "recipe", recipe_id: recipe, target_g: 950 });
    state.size = 400;
    expect((await grams(fixture, meal))[0]).toEqual([400_000, "auto"]);
  });

  test("keeps the stored grams without nutrition, and for a day that can't be balanced", async () => {
    const fixture = await household();
    const { me, recipe, state, world } = fixture;
    const meal = await add(fixture, "2026-03-05", 2, { kind: "cook", recipe_id: recipe }, [auto(me, 300)]);
    state.lacking = world.food("Test pesto");
    expect(await grams(fixture, meal)).toEqual([[300_000, "auto"]]);

    const plain = await newFixture();
    const person = plain.world.person("Test Three");
    const other = await add(plain, "2026-03-05", 2, { kind: "cook", recipe_id: plain.world.recipe("Test soup") }, [auto(person, 320)]);
    expect(await grams(plain, other)).toEqual([[320_000, "auto"]]);
  });

  test("counts a day outside the week for leftovers eaten on it", async () => {
    const fixture = await household();
    const { me, recipe, planner, home, state } = fixture;
    const cooked = await add(fixture, "2026-03-07", 2, { kind: "cook", recipe_id: recipe }, [auto(me)]);
    const dish_id = (await mealOf(fixture, cooked)).dish_id ?? expect.unreachable("a dish");
    const leftovers = await add(fixture, "2026-03-10", 1, { kind: "from_batch", batch_dish_id: dish_id }, [auto(me)]);
    const meal = (await planner.getWeek(home, { date: day("2026-03-07") })).meals.find((row) => row.id === cooked);
    expect(Number(meal?.later_g)).toBe(700_000);
    expect(Number(meal?.batch_g)).toBe(1_400_000);
    expect(state.asked.at(-1)?.days.map((each) => each.date)).toContain("2026-03-10");
    expect(await grams(fixture, leftovers, "2026-03-10")).toEqual([[700_000, "auto"]]);
  });

  test("freezes what later meals eat from a batch once it is cooked, and undoing frees them", async () => {
    const fixture = await household();
    const { me, recipe, planner, home, state } = fixture;
    const cooked = await add(fixture, "2026-03-05", 2, { kind: "cook", recipe_id: recipe }, [auto(me)]);
    const dish_id = (await mealOf(fixture, cooked)).dish_id ?? expect.unreachable("a dish");
    const leftovers = await add(fixture, "2026-03-10", 1, { kind: "from_batch", batch_dish_id: dish_id }, [auto(me)]);
    const cook_id = newId(CookId);
    const meal = { entry_id: cooked, cook_id, recipe_id: recipe, eaten: [{ person_id: me, grams: 700 }] };
    const settled = await planner.checkCooked(home, meal);
    expect(settled.map((row) => [row.entry_id, row.grams])).toContainEqual([leftovers, 700]);
    // What stock holds has changed by now, and the portions with it: the ones from before are kept.
    state.size = 500;
    await planner.markCooked(home, { ...meal, settled });
    expect(await grams(fixture, leftovers, "2026-03-10")).toEqual([[700_000, "auto"]]);
    expect(await grams(fixture, cooked)).toEqual([[700_000, "auto"]]);

    await planner.unmarkCooked(home, { cook_id });
    expect(await grams(fixture, leftovers, "2026-03-10")).toEqual([[500_000, "auto"]]);
    expect(await grams(fixture, cooked)).toEqual([[500_000, "auto"]]);
  });

  test("locks a portion that was cooked with another amount", async () => {
    const fixture = await household();
    const { me, recipe, planner, home } = fixture;
    const cooked = await add(fixture, "2026-03-05", 2, { kind: "cook", recipe_id: recipe }, [auto(me)]);
    await planner.markCooked(home, { entry_id: cooked, cook_id: newId(CookId), recipe_id: recipe, eaten: [{ person_id: me, grams: 650 }] });
    expect(await grams(fixture, cooked)).toEqual([[650_000, "manual"]]);
  });

  test("are previewed for a meal before it is added", async () => {
    const fixture = await household();
    const { me, recipe, planner, home, slots, state, world } = fixture;
    const other = world.person("Test Two");
    const slot_id = slots[2] ?? expect.unreachable("a slot");
    const entry_id = newId(PlanEntryId);
    const preview = () =>
      planner.previewPortions(home, { date: day("2026-03-05"), slot_id, entry_id, what: { kind: "cook", recipe_id: recipe }, portions: [{ person_id: me, grams: null, origin: "auto" }, { person_id: other, grams: null, origin: "auto" }] });
    expect((await preview()).people).toEqual([
      { person_id: me, capable: true, grams: 700, unbalanced: null },
      { person_id: other, capable: false, grams: null, unbalanced: null },
    ]);
    const pesto = world.food("Test pesto");
    state.lacking = pesto;
    expect((await preview()).people[0]).toMatchObject({ capable: true, grams: null, unbalanced: { slot_id, food_id: pesto, codes: ["protein"], label: { name: "Test pesto" } } });
    // Why is only for someone with nutrition on (A4).
    state.tracking = [other];
    const asked = await planner.previewPortions(contextFor({ person: me }), { date: day("2026-03-05"), slot_id, entry_id, what: { kind: "cook", recipe_id: recipe }, portions: [{ person_id: other, grams: null, origin: "auto" }] });
    expect(asked.people[0]?.unbalanced).toBeNull();
    expect((await week(fixture)).meals).toEqual([]);
  });
});
