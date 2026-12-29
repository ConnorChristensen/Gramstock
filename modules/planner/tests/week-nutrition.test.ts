import { describe, expect, test } from "bun:test";
import type { TotalsInput } from "@gramstock/nutrition-contract/inputs";
import type { NutritionForPlanner } from "@gramstock/planner-contract/ports";
import { newId, CookId, PersonId } from "@gramstock/shared/ids";
import { add, contextFor, day, newFixture, portion, refusal } from "./support.ts";

/** Nutrition as the planner sees it: who has it on, and what it was asked to add up. */
function fakeNutrition(tracking: PersonId[]) {
  const asked: TotalsInput[] = [];
  const port: NutritionForPlanner = {
    autoPortions: () => Promise.resolve({ days: [] }),
    listTracking: () => Promise.resolve({ person_ids: tracking }),
    totals: (_context, input) => {
      asked.push(input);
      // Nothing is saved of any day gone by.
      const not_saved = (input.past ?? []).map((date) => ({ person_id: PersonId.parse(tracking[0]), date: day(date) }));
      return Promise.resolve({ reader: { energy_unit: "kcal", on_target_percent: 10, close_percent: 20 }, days: [], weeks: [], not_saved, names: [] });
    },
  };
  return { port, asked };
}

describe("the week's nutrition (F6)", () => {
  test("sends each tracking person's meals from today on, a cooked batch with its cook", async () => {
    const tracking: PersonId[] = [];
    const { port, asked } = fakeNutrition(tracking);
    const fixture = await newFixture(undefined, { nutrition: port });
    const { planner, world } = fixture;
    const [me, other] = [world.person("Test One"), world.person("Test Two")];
    const home = contextFor({ person: me });
    tracking.push(me);
    const recipe = world.recipe("Test chili");
    const bar = world.food("Test bar");
    const cooked = await add(fixture, "2026-03-05", 2, { kind: "cook", recipe_id: recipe }, [portion(me, 300), portion(other, 200)]);
    const dish_id = (await planner.getWeek(home, {})).meals[0]?.dish_id ?? expect.unreachable("a dish");
    const leftovers = await add(fixture, "2026-03-06", 1, { kind: "from_batch", batch_dish_id: dish_id }, [portion(me, 250)]);
    const snack = await add(fixture, "2026-03-05", 3, { kind: "food", food_id: bar }, [portion(me, 40)]);

    const view = await planner.getWeekNutrition(home, {});
    expect(asked[0]?.past).toEqual(["2026-03-02", "2026-03-03"]);
    expect(view.not_saved).toEqual([{ person_id: me, date: day("2026-03-02") }, { person_id: me, date: day("2026-03-03") }]);
    const cook = { kind: "recipe" as const, recipe_id: recipe };
    expect(asked[0]?.days.map((each) => [each.person_id, each.date, each.meals.length])).toEqual([[me, "2026-03-05", 2], [me, "2026-03-06", 1]]);
    const sent = asked[0]?.days.flatMap((each) => each.meals) ?? [];
    expect(sent).toContainEqual({ entry_id: cooked, served: cook, grams: 300, plate_weighed: false });
    expect(sent).toContainEqual({ entry_id: snack, served: { kind: "food", food_id: bar }, grams: 40, plate_weighed: false });
    expect(sent).toContainEqual({ entry_id: leftovers, served: cook, grams: 250, plate_weighed: false });

    const cook_id = newId(CookId);
    await planner.markCooked(home, { entry_id: cooked, cook_id, recipe_id: recipe, eaten: [{ person_id: me, grams: 320 }] });
    await planner.getWeekNutrition(home, {});
    expect(asked[1]?.days.at(-1)?.meals).toEqual([{ entry_id: leftovers, served: { kind: "cook", cook_id, recipe_id: recipe }, grams: 250, plate_weighed: false }]);
  });

  test("is refused to someone with nutrition off, and without the module", async () => {
    const { port } = fakeNutrition([]);
    const on = await newFixture(undefined, { nutrition: port });
    expect((await refusal(() => on.planner.getWeekNutrition(on.home, {}))).code).toBe("nutrition_off");
    const without = await newFixture();
    expect((await refusal(() => without.planner.getWeekNutrition(without.home, {}))).code).toBe("nutrition_off");
  });
});
