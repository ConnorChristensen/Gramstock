import { describe, expect, test } from "bun:test";
import type { SnapshotInput, TotalsInput } from "@gramstock/nutrition-contract/inputs";
import { LocalDate } from "@gramstock/shared/dates";
import { newId, PlanEntryId } from "@gramstock/shared/ids";
import type { FoodId, PersonId, RecipeId } from "@gramstock/shared/ids";
import { contextFor, newFixture, turnOn } from "./support.ts";
import type { Fixture } from "./support.ts";

/** The fixtures' clock says Wednesday 4 March 2026. */
const day = (date: number) => LocalDate.parse(`2026-03-${String(date).padStart(2, "0")}`);

async function household() {
  const fixture = newFixture();
  await turnOn(fixture);
  await fixture.nutrition.startSaving(fixture.home, { today: day(4) });
  const oats = fixture.world.food("Test oats");
  await setValues(fixture, oats, 400);
  return { ...fixture, oats, me: fixture.home.person };
}

async function setValues(fixture: Fixture, food_id: FoodId, energy: number) {
  const { updated_at } = await fixture.nutrition.getFoodValues(fixture.home, { food_id });
  await fixture.nutrition.setFoodValues(fixture.home, { food_id, values: [{ code: "energy_kcal", per_100: energy, source: "label" }], expected_updated_at: updated_at });
}

async function setEnergy(fixture: Fixture, person: PersonId, amount: number) {
  const context = contextFor({ person });
  const { updated_at } = await fixture.nutrition.getSettings(context);
  await fixture.nutrition.setTargets(context, { targets: [{ code: "energy_kcal", amount }], on_target_percent: 10, close_percent: 20, expected_updated_at: updated_at });
}

type Entry = SnapshotInput["entries"][number];

const ate = (served: { food: FoodId } | { recipe: RecipeId }, ...portions: (readonly [PersonId, number])[]): Entry => ({
  entry_id: newId(PlanEntryId),
  served: "food" in served ? { kind: "food", food_id: served.food } : { kind: "recipe", recipe_id: served.recipe },
  portions: portions.map(([person_id, grams]) => ({ person_id, grams })),
});

const past = (fixture: Fixture, ...dates: LocalDate[]) => fixture.nutrition.totals(fixture.home, { days: [], past: dates });

const energy = (min: number, avg = min, max = min) => ({ status: "known" as const, range: { min, avg, max } });

describe("the days to save (F10)", () => {
  test("none before saving was installed, one after the other from then on", async () => {
    const fixture = newFixture();
    await turnOn(fixture);
    const { nutrition, home } = fixture;
    // Nothing is due before saving has begun.
    expect((await nutrition.daysToSave(home, { until: day(10) })).dates).toEqual([]);
    // Nutrition has been on since the 4th, and saving is installed on the 8th.
    await nutrition.startSaving(home, { today: day(8) });
    await nutrition.startSaving(home, { today: day(9) });
    expect((await nutrition.daysToSave(home, { until: day(10) })).dates).toEqual([day(8), day(9), day(10)]);
    await nutrition.snapshot(home, { date: day(8), entries: [], skipped: [] });
    expect((await nutrition.daysToSave(home, { until: day(10) })).dates).toEqual([day(9), day(10)]);
    expect((await nutrition.daysToSave(home, { until: day(7) })).dates).toEqual([]);
  });

  test("none while nobody has nutrition on, and none of the days it was off", async () => {
    const fixture = newFixture();
    const { nutrition, home, advance } = fixture;
    await nutrition.startSaving(home, { today: day(1) });
    expect((await nutrition.daysToSave(home, { until: day(10) })).dates).toEqual([]);
    await nutrition.snapshot(home, { date: day(2), entries: [], skipped: [] });
    // Nothing was saved, so nothing says the day is done.
    await turnOn(fixture);
    expect((await nutrition.daysToSave(home, { until: day(5) })).dates).toEqual([day(4), day(5)]);

    await nutrition.snapshot(home, { date: day(4), entries: [], skipped: [] });
    const { updated_at } = await nutrition.getSettings(home);
    await nutrition.updateSettings(home, { tracking: false, expected_updated_at: updated_at });
    expect((await nutrition.daysToSave(home, { until: day(8) })).dates).toEqual([]);
    advance(5 * 86_400_000);
    await turnOn(fixture);
    expect((await nutrition.daysToSave(home, { until: day(10) })).dates).toEqual([day(9), day(10)]);
  });
});

describe("a saved day (F10)", () => {
  test("keeps its values whatever changes afterwards, and is saved only once", async () => {
    const fixture = await household();
    const { nutrition, home, me, oats, world } = fixture;
    await setEnergy(fixture, me, 2000);
    const porridge = world.recipe("Test porridge", [[oats, 100]], { finished: 200 });
    const breakfast = ate({ recipe: porridge.id }, [me, 1000]);
    await nutrition.snapshot(home, { date: day(4), entries: [breakfast], skipped: [] });

    await setValues(fixture, oats, 100);
    world.rename(oats, "Test other oats");
    await nutrition.snapshot(home, { date: day(4), entries: [ate({ food: oats }, [me, 1000])], skipped: [] });

    const result = await past(fixture, day(4));
    expect(result.days.map((each) => [each.person_id, each.date, each.values.energy_kcal, each.marks])).toEqual([[me, day(4), energy(2000), { energy_kcal: { status: "on", side: null, could_be: false } }]]);
    expect(result.not_saved).toEqual([]);
    expect(result.names).toContainEqual({ food_id: oats, name: "Test oats" });
    expect(result.weeks[0]?.nutrients.energy_kcal).toMatchObject({ days: 1, target: 2000 });
    expect(result.weeks[0]?.estimated).toEqual([]);
    const events = (await nutrition.listEvents(home, {})).filter((event) => event.type === "nutrition.day.changed");
    expect(events.map((event) => event.subject)).toEqual([day(4)]);
  });

  test("a missing value stays as it was saved, and a range stays a range", async () => {
    const fixture = await household();
    const { nutrition, home, me, oats, world } = fixture;
    const pesto = world.food("Test pesto");
    const chocolate = world.food("Test chocolate", { kind: "category" });
    const bars = [world.food("Test bar 1"), world.food("Test bar 2")];
    world.put(chocolate, ...bars);
    await setValues(fixture, bars[0] ?? chocolate, 500);
    await setValues(fixture, bars[1] ?? chocolate, 600);
    const entries = [ate({ food: oats }, [me, 100]), ate({ food: pesto }, [me, 50]), ate({ food: chocolate }, [me, 100])];
    const live = await nutrition.totals(home, { days: [{ person_id: me, date: day(4), meals: entries.map(({ entry_id, served, portions }) => ({ entry_id, served, grams: portions[0]?.grams ?? 0 })) }] });
    await nutrition.snapshot(home, { date: day(4), entries, skipped: [] });

    const saved = await past(fixture, day(4));
    const [before, after] = [live.days[0], saved.days[0]];
    expect(after?.values.energy_kcal).toEqual({ status: "at_least", range: { min: 900, avg: 950, max: 1000 }, could_add: 450, missing: [pesto] });
    expect(after?.values.protein.status).toBe("at_least");
    expect(after?.values).toEqual(before?.values ?? expect.unreachable("a day"));
    expect(after?.fruit_veg).toEqual(before?.fruit_veg ?? expect.unreachable("a day"));
    expect(after?.accuracy).toEqual(before?.accuracy ?? expect.unreachable("a day"));
    expect(saved.weeks[0]?.ranged_by).toEqual(live.weeks[0]?.ranged_by ?? []);
  });

  test("has the grams only of those with nutrition on, and each day's own targets", async () => {
    const fixture = await household();
    const { nutrition, home, me, oats, world, advance } = fixture;
    const off = world.person("Test Two");
    await setEnergy(fixture, me, 2000);
    await nutrition.snapshot(home, { date: day(4), entries: [ate({ food: oats }, [me, 500], [off, 300])], skipped: [] });
    advance(86_400_000);
    await setEnergy(fixture, me, 1000);
    await turnOn(fixture, contextFor({ person: off }));

    const result = await past(fixture, day(4), day(3));
    expect(result.days.map((each) => [each.person_id, each.date, each.marks.energy_kcal])).toEqual([[me, day(4), { status: "on", side: null, could_be: false }]]);
    expect(result.not_saved).toContainEqual({ person_id: off, date: day(4) });
    expect(result.not_saved).toContainEqual({ person_id: me, date: day(3) });
    expect(result.not_saved).toContainEqual({ person_id: off, date: day(3) });
    expect(result.not_saved).toHaveLength(3);
  });

  test("keeps what was skipped of it, as it was that day", async () => {
    const fixture = await household();
    const { nutrition, home, me, oats } = fixture;
    await setEnergy(fixture, me, 2000);
    await nutrition.snapshot(home, { date: day(4), entries: [ate({ food: oats }, [me, 250])], skipped: [{ person_id: me, skipped_share: 0.5, skipped_meals: 1 }] });
    const result = await past(fixture, day(4));
    // 1000 kcal of the 1000 left of the target.
    expect(result.days[0]?.marks.energy_kcal).toEqual({ status: "on", side: null, could_be: false });
    expect(result.weeks[0]).toMatchObject({ skipped_days: 1, skipped_meals: 1 });
  });

  test("shares a week with the days still to come", async () => {
    const fixture = await household();
    const { nutrition, home, me, oats } = fixture;
    await nutrition.snapshot(home, { date: day(4), entries: [ate({ food: oats }, [me, 500])], skipped: [] });
    const live: TotalsInput["days"][number] = { person_id: me, date: day(5), meals: [{ entry_id: newId(PlanEntryId), served: { kind: "food", food_id: oats }, grams: 250 }] };
    await setValues(fixture, oats, 200);
    const result = await nutrition.totals(home, { days: [live], past: [day(4)] });
    expect(result.days.map((each) => [each.date, each.values.energy_kcal])).toEqual([[day(4), energy(2000)], [day(5), energy(500)]]);
    expect(result.weeks[0]?.nutrients.energy_kcal).toMatchObject({ days: 2, total: { min: 2500, avg: 2500, max: 2500 } });
  });
});

describe("a meal of a saved day eaten afterwards (F10)", () => {
  async function saved() {
    const fixture = await household();
    const { nutrition, home, me, oats, world } = fixture;
    const other = world.person("Test Two");
    await turnOn(fixture, contextFor({ person: other }));
    const untracked = world.person("Test Three");
    const lunch = ate({ food: oats }, [me, 500]);
    await nutrition.snapshot(home, { date: day(4), entries: [lunch], skipped: [{ person_id: other, skipped_share: 0.25, skipped_meals: 1 }] });
    return { ...fixture, other, untracked, lunch };
  }

  test("changes who ate and how much, and never the values", async () => {
    const fixture = await saved();
    const { nutrition, home, me, other, untracked, lunch, oats } = fixture;
    await setValues(fixture, oats, 100);
    const correction = {
      date: day(4),
      entries: [{ ...lunch, portions: [{ person_id: me, grams: 300 }, { person_id: other, grams: 100 }, { person_id: untracked, grams: 100 }] }],
      skipped: [{ person_id: other, skipped_share: 0, skipped_meals: 0 }],
    };
    await nutrition.correctSnapshot(home, correction);
    await nutrition.correctSnapshot(home, correction);

    const result = await past(fixture, day(4));
    const eaten = new Map(result.days.map((each) => [each.person_id, each.values.energy_kcal]));
    expect([eaten.size, eaten.get(me), eaten.get(other)]).toEqual([2, energy(1200), energy(400)]);
    // Eating the meal ended the skip.
    expect(result.weeks.map((week) => week.skipped_meals)).toEqual([0, 0]);
    const events = (await nutrition.listEvents(home, {})).filter((event) => event.type === "nutrition.day.changed");
    expect(events).toHaveLength(2);
  });

  test("does nothing to a day that isn't saved", async () => {
    const fixture = await saved();
    const { nutrition, home, me, lunch } = fixture;
    await nutrition.correctSnapshot(home, { date: day(3), entries: [{ ...lunch, portions: [] }], removed: [lunch.entry_id], skipped: [] });
    const result = await past(fixture, day(3), day(4));
    expect(result.days.find((each) => each.person_id === me)?.values.energy_kcal).toEqual(energy(2000));
  });

  test("values an added meal as it is now, and keeps that from then on", async () => {
    const fixture = await saved();
    const { nutrition, home, me, oats, lunch } = fixture;
    await setValues(fixture, oats, 100);
    const late = ate({ food: oats }, [me, 200]);
    const correction = { date: day(4), entries: [late], skipped: [] };
    await nutrition.correctSnapshot(home, correction);
    await setValues(fixture, oats, 900);
    await nutrition.correctSnapshot(home, correction);
    const mine = async () => (await past(fixture, day(4))).days.find((each) => each.person_id === me)?.values.energy_kcal;
    // The lunch saved at 400 per 100 g, and the meal added at 100.
    expect(await mine()).toEqual(energy(2200));

    const removal = { date: day(4), entries: [], removed: [lunch.entry_id], skipped: [] };
    await nutrition.correctSnapshot(home, removal);
    const events = (await nutrition.listEvents(home, {})).length;
    await nutrition.correctSnapshot(home, removal);
    expect((await nutrition.listEvents(home, {})).length).toBe(events);
    expect(await mine()).toEqual(energy(200));
  });

  test("changes a skip only for those whose skips were changed", async () => {
    const fixture = await household();
    const { nutrition, home, me, oats } = fixture;
    const skipping = (skipped_meals: number) => [{ person_id: me, skipped_share: skipped_meals / 4, skipped_meals }];
    await nutrition.snapshot(home, { date: day(4), entries: [ate({ food: oats }, [me, 500])], skipped: skipping(1) });
    const correct = async (meals: number, reskipped: PersonId[]) => {
      await nutrition.correctSnapshot(home, { date: day(4), entries: [], skipped: skipping(meals), reskipped });
      return (await past(fixture, day(4))).weeks[0]?.skipped_meals;
    };
    // As the plan would count it after a slot was removed: not a change anyone made to this day.
    expect(await correct(0, [])).toBe(1);
    expect(await correct(2, [me])).toBe(2);
    expect(await correct(0, [me])).toBe(0);
  });

  test("says whether the week's plates were weighed", async () => {
    const fixture = await saved();
    const { nutrition, home, me, lunch } = fixture;
    const mine = async () => (await past(fixture, day(4))).weeks.find((week) => week.person_id === me)?.plates_weighed;
    expect(await mine()).toBe("none");
    await nutrition.correctSnapshot(home, { date: day(4), entries: [{ ...lunch, portions: [{ person_id: me, grams: 500, plate_weighed: true }] }], skipped: [] });
    expect(await mine()).toBe("all");
  });
});
