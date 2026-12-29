// Correcting a day gone by (F10a). Who skips one is in `skips.test.ts`.
import { describe, expect, test } from "bun:test";
import { CookId, newId, PlanEntryId } from "@gramstock/shared/ids";
import { add, contextFor, day, mealOf, newFixture, portion, refusal, week } from "./support.ts";
import type { Fixture } from "./support.ts";

/** The clock is on Wednesday 4 March 2026. */
const PAST = "2026-03-02";

async function household() {
  const fixture = await newFixture();
  return { ...fixture, me: fixture.world.person("Test One"), other: fixture.world.person("Test Two"), recipe: fixture.world.recipe("Test chili") };
}

type Household = Awaited<ReturnType<typeof household>>;

/** A meal added to a day gone by. */
async function added(fixture: Household, portions = [portion(fixture.me, 300)]): Promise<PlanEntryId> {
  const id = newId(PlanEntryId);
  await fixture.planner.addPastEntry(fixture.home, { id, date: day(PAST), slot_id: fixture.slots[1] ?? expect.unreachable("slot"), what: { kind: "cook", recipe_id: fixture.recipe }, portions });
  return id;
}

const eaten = async (fixture: Fixture, id: PlanEntryId) => (await mealOf(fixture, id)).portions.map((row) => [row.person_id, Number(row.grams) / 1000, row.origin]);
const events = async (fixture: Fixture) => (await fixture.planner.listEvents(fixture.home, {})).length;

describe("a meal added to a day gone by", () => {
  test("is repeat-safe, and typed rather than worked out", async () => {
    const fixture = await household();
    const id = newId(PlanEntryId);
    const input = { id, date: day(PAST), slot_id: fixture.slots[1] ?? expect.unreachable("slot"), what: { kind: "cook" as const, recipe_id: fixture.recipe }, portions: [{ person_id: fixture.me, grams: 300, origin: "auto" as const }] };
    await fixture.planner.addPastEntry(fixture.home, input);
    const after = await events(fixture);
    await fixture.planner.addPastEntry(fixture.home, input);
    expect(await events(fixture)).toBe(after);
    expect(await eaten(fixture, id)).toEqual([[fixture.me, 300, "manual"]]);
  });

  test("is only for a day before today, in the other direction from adding ahead", async () => {
    const fixture = await household();
    const input = { id: newId(PlanEntryId), date: day("2026-03-04"), slot_id: fixture.slots[1] ?? expect.unreachable("slot"), what: { kind: "cook" as const, recipe_id: fixture.recipe }, portions: [portion(fixture.me, 1)] };
    expect(await refusal(() => fixture.planner.addPastEntry(fixture.home, input))).toEqual({ code: "day_not_past" });
    expect(await refusal(() => fixture.planner.addEntry(fixture.home, { ...input, date: day(PAST) }))).toEqual({ code: "day_past" });
    expect(await refusal(() => fixture.planner.addPastEntry(contextFor({ permissions: ["planner:read"] }), input))).toMatchObject({ code: "permission_denied" });
  });
});

describe("who ate a meal of a day gone by", () => {
  test("is changed against the version read, and the same again changes nothing", async () => {
    const fixture = await household();
    const id = await added(fixture);
    const { updated_at } = await mealOf(fixture, id);
    const change = { id, portions: [{ person_id: fixture.me, grams: 300 }, { person_id: fixture.other, grams: 120 }], expected_updated_at: updated_at };
    await fixture.planner.correctEntry(fixture.home, change);
    const after = await events(fixture);
    await fixture.planner.correctEntry(fixture.home, change);
    expect(await events(fixture)).toBe(after);
    expect(await eaten(fixture, id)).toEqual([[fixture.me, 300, "manual"], [fixture.other, 120, "manual"]]);
    expect((await refusal(() => fixture.planner.correctEntry(fixture.home, { ...change, portions: [{ person_id: fixture.me, grams: 1 }] }))).code).toBe("changed_since_read");
  });

  test("is changed on a cooked meal too, which keeps what wasn't touched and loses the weighing of what was", async () => {
    const fixture = await household();
    const id = await added(fixture, [portion(fixture.me, 300), portion(fixture.other, 200)]);
    const cook_id = newId(CookId);
    await fixture.planner.markCooked(fixture.home, { entry_id: id, cook_id, recipe_id: fixture.recipe, plates_weighed: true, eaten: [{ person_id: fixture.me, grams: 300 }, { person_id: fixture.other, grams: 200 }] });
    const meal = await mealOf(fixture, id);
    await fixture.planner.correctEntry(fixture.home, { id, portions: [{ person_id: fixture.me, grams: 300 }, { person_id: fixture.other, grams: 250 }], expected_updated_at: meal.updated_at });
    const saved = (await fixture.planner.dayToSave(fixture.home, { date: day(PAST) })).entries[0]?.portions;
    expect(saved).toEqual([{ person_id: fixture.me, grams: 300, plate_weighed: true }, { person_id: fixture.other, grams: 250, plate_weighed: false }]);

    // Nobody ate it after all: what was cooked stays on the plan.
    await fixture.planner.correctEntry(fixture.home, { id, portions: [], expected_updated_at: (await mealOf(fixture, id)).updated_at });
    expect(await eaten(fixture, id)).toEqual([]);
  });

  test("needs a day gone by, someone for a meal that wasn't marked, and someone of the household", async () => {
    const fixture = await household();
    const id = await added(fixture);
    const { updated_at } = await mealOf(fixture, id);
    const change = { id, portions: [], expected_updated_at: updated_at };
    expect(await refusal(() => fixture.planner.correctEntry(fixture.home, change))).toMatchObject({ code: "invalid_input", field: "portions" });
    expect((await refusal(() => fixture.planner.correctEntry(fixture.home, { ...change, portions: [{ person_id: contextFor().person, grams: 1 }] }))).code).toBe("person_not_found");
    const ahead = await add(fixture, "2026-03-05", 1, { kind: "cook", recipe_id: fixture.recipe }, [portion(fixture.me, 100)]);
    expect((await refusal(() => fixture.planner.correctEntry(fixture.home, { ...change, id: ahead }))).code).toBe("day_not_past");
  });

  test("ends a skip of the meal", async () => {
    const fixture = await household();
    const id = await added(fixture);
    const slot_id = fixture.slots[1] ?? expect.unreachable("slot");
    await fixture.planner.skipMeal(fixture.home, { date: day(PAST), slot_id, people: [fixture.other] });
    await fixture.planner.correctEntry(fixture.home, { id, portions: [{ person_id: fixture.me, grams: 300 }, { person_id: fixture.other, grams: 100 }], expected_updated_at: (await mealOf(fixture, id)).updated_at });
    expect((await week(fixture)).skips).toEqual([]);
  });
});

describe("taking a meal off a day gone by", () => {
  test("takes a cooked one too, repeat-safe, but not one that others are eaten from", async () => {
    const fixture = await household();
    const id = await added(fixture);
    await fixture.planner.markCooked(fixture.home, { entry_id: id, cook_id: newId(CookId), recipe_id: fixture.recipe, eaten: [{ person_id: fixture.me, grams: 300 }] });
    const dish_id = (await mealOf(fixture, id)).dish_id ?? expect.unreachable("dish");
    const later = newId(PlanEntryId);
    await fixture.planner.addPastEntry(fixture.home, { id: later, date: day("2026-03-03"), slot_id: fixture.slots[0] ?? expect.unreachable("slot"), what: { kind: "from_batch", batch_dish_id: dish_id }, portions: [portion(fixture.me, 100)] });
    expect(await refusal(() => fixture.planner.removePastEntry(fixture.home, { id }))).toEqual({ code: "batch_in_use", entry_ids: [later] });
    await fixture.planner.removePastEntry(fixture.home, { id: later });
    await fixture.planner.removePastEntry(fixture.home, { id });
    const after = await events(fixture);
    await fixture.planner.removePastEntry(fixture.home, { id });
    expect(await events(fixture)).toBe(after);
    expect((await week(fixture)).meals).toEqual([]);
  });

  test("is refused for a day still to come", async () => {
    const fixture = await household();
    const id = await add(fixture, "2026-03-05", 1, { kind: "cook", recipe_id: fixture.recipe }, [portion(fixture.me, 100)]);
    expect(await refusal(() => fixture.planner.removePastEntry(fixture.home, { id }))).toEqual({ code: "day_not_past" });
  });
});
