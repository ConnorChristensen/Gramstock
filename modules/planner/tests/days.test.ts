import { describe, expect, test } from "bun:test";
import type { NutritionForPlanner } from "@gramstock/planner-contract/ports";
import { CookId, newId, PersonId, PlanEntryId } from "@gramstock/shared/ids";
import { add, contextFor, day, mealOf, newFixture, portion, week } from "./support.ts";

/** Nutrition that sizes every open meal to 700 g. */
const nutrition: NutritionForPlanner = {
  listTracking: () => Promise.resolve({ person_ids: [] }),
  totals: () => Promise.resolve({ reader: { energy_unit: "kcal", on_target_percent: 10, close_percent: 20 }, days: [], weeks: [], not_saved: [], names: [] }),
  autoPortions: (_context, input) =>
    Promise.resolve({
      days: input.days.map((asked) => ({
        status: "balanced" as const,
        person_id: PersonId.parse(asked.person_id),
        date: day(asked.date),
        portions: asked.meals.filter((meal) => !meal.fixed).map((meal) => ({ entry_id: PlanEntryId.parse(meal.entry_id), grams: 700 })),
      })),
    }),
};

async function household() {
  const fixture = await newFixture(undefined, { nutrition });
  const [me, other] = [fixture.world.person("Test One"), fixture.world.person("Test Two")];
  return { ...fixture, me, other, home: contextFor({ person: me }), recipe: fixture.world.recipe("Test chili"), bar: fixture.world.food("Test bar") };
}

describe("a day that has ended (F10)", () => {
  test("keeps what its automatic portions came to", async () => {
    const fixture = await household();
    const { planner, home, me, recipe } = fixture;
    const meal = await add(fixture, "2026-03-05", 2, { kind: "cook", recipe_id: recipe }, [{ person_id: me, grams: 100, origin: "auto" }]);
    const later = await add(fixture, "2026-03-06", 2, { kind: "cook", recipe_id: recipe }, [{ person_id: me, grams: 100, origin: "auto" }]);
    fixture.advance(86_400_000);
    await planner.settleDay(home, { date: "2026-03-05" });
    await planner.settleDay(home, { date: "2026-03-05" });
    // The day has passed, so reading the week works nothing out for it: the stored grams show.
    fixture.advance(86_400_000);
    expect((await mealOf(fixture, meal)).portions.map((row) => Number(row.grams))).toEqual([700_000]);
    const sent = await planner.dayToSave(home, { date: "2026-03-05" });
    expect(sent.entries).toEqual([{ entry_id: meal, served: { kind: "recipe", recipe_id: recipe }, portions: [{ person_id: me, grams: 700, plate_weighed: false }] }]);
    // The day after is not stored.
    expect((await planner.dayToSave(home, { date: "2026-03-06" })).entries[0]).toMatchObject({ entry_id: later, portions: [{ grams: 100 }] });
  });

  test("has every meal with who ate, a cooked batch with its cook, and what each person skipped", async () => {
    const fixture = await household();
    const { planner, home, me, other, recipe, bar } = fixture;
    const cooked = await add(fixture, "2026-03-05", 2, { kind: "cook", recipe_id: recipe }, [portion(me, 300)]);
    const snack = await add(fixture, "2026-03-05", 3, { kind: "food", food_id: bar }, [portion(me, 40), portion(other, 20)]);
    const slot = (await week(fixture)).slots[0]?.id ?? expect.unreachable("a slot");
    await planner.skipMeal(home, { date: "2026-03-05", slot_id: slot, people: [other] });
    const cook_id = newId(CookId);
    await planner.markCooked(home, { entry_id: cooked, cook_id, recipe_id: recipe, eaten: [{ person_id: me, grams: 320 }] });

    const sent = await planner.dayToSave(home, { date: "2026-03-05" });
    expect(sent.entries.map((entry) => [entry.entry_id, entry.served.kind, entry.portions.length])).toEqual([[cooked, "cook", 1], [snack, "food", 2]]);
    expect(sent.skipped).toContainEqual({ person_id: me, skipped_share: 0, skipped_meals: 0 });
    expect(sent.skipped).toContainEqual({ person_id: other, skipped_share: 0.25, skipped_meals: 1 });
    expect(await planner.mealDay(home, { id: snack })).toEqual(day("2026-03-05"));
    expect(await planner.mealDay(home, { id: newId(PlanEntryId) })).toBeNull();
  });

  test("says which cooks are still to be eaten from", async () => {
    const fixture = await household();
    const { planner, home, me, recipe } = fixture;
    const cooked = await add(fixture, "2026-03-05", 2, { kind: "cook", recipe_id: recipe }, [portion(me, 300)]);
    const dish_id = (await week(fixture)).meals[0]?.dish_id ?? expect.unreachable("a dish");
    await add(fixture, "2026-03-07", 2, { kind: "from_batch", batch_dish_id: dish_id }, [portion(me, 250)]);
    const cook_id = newId(CookId);
    await planner.markCooked(home, { entry_id: cooked, cook_id, recipe_id: recipe, eaten: [{ person_id: me, grams: 300 }] });
    const among = [cook_id, newId(CookId)];
    expect(await planner.cooksToCome(home, { from: "2026-03-07", among })).toEqual([cook_id]);
    expect(await planner.cooksToCome(home, { from: "2026-03-08", among })).toEqual([]);
  });
});
