import { describe, expect, test } from "bun:test";
import type { AutoPortionsInput, TotalsInput } from "@gramstock/nutrition-contract/inputs";
import type { NutritionForPlanner } from "@gramstock/planner-contract/ports";
import { CookId, MealSlotId, newId, PersonId, PlanEntryId } from "@gramstock/shared/ids";
import { add, contextFor, day, mealOf, newFixture, refusal, week } from "./support.ts";
import type { Fixture } from "./support.ts";

const DAY = "2026-03-05";

/** Nutrition that records what it is asked, and sizes nothing. */
function fakeNutrition() {
  const tracking: PersonId[] = [];
  const sized: AutoPortionsInput[] = [];
  const added: TotalsInput[] = [];
  const port: NutritionForPlanner = {
    listTracking: () => Promise.resolve({ person_ids: tracking }),
    autoPortions: (_context, input) => {
      sized.push(input);
      return Promise.resolve({ days: input.days.map((each) => ({ status: "balanced" as const, person_id: PersonId.parse(each.person_id), date: day(each.date), portions: [] })) });
    },
    totals: (_context, input) => {
      added.push(input);
      return Promise.resolve({ reader: { energy_unit: "kcal", on_target_percent: 10, close_percent: 20 }, days: [], weeks: [], not_saved: [], names: [] });
    },
  };
  return { port, tracking, sized, added };
}

async function household() {
  const nutrition = fakeNutrition();
  const fixture = await newFixture(undefined, { nutrition: nutrition.port });
  const [me, other] = [fixture.world.person("Test One"), fixture.world.person("Test Two")];
  const home = contextFor({ person: me });
  nutrition.tracking.push(me);
  return { ...fixture, home, me, other, nutrition, recipe: fixture.world.recipe("Test chili") };
}

type Household = Awaited<ReturnType<typeof household>>;

const slotOf = (fixture: Fixture, at: number): MealSlotId => fixture.slots[at] ?? expect.unreachable("no such slot");
const skip = (fixture: Household, slot: number, ...people: PersonId[]) => fixture.planner.skipMeal(fixture.home, { date: day(DAY), slot_id: slotOf(fixture, slot), people });
const undo = (fixture: Household, slot: number, ...people: PersonId[]) => fixture.planner.undoSkip(fixture.home, { date: day(DAY), slot_id: slotOf(fixture, slot), people });
const skipsOf = async (fixture: Household) => (await week(fixture)).skips.map((row) => [row.slot_id, row.person_id]);
const events = async (fixture: Household) => (await fixture.planner.listEvents(fixture.home, {})).length;
const portion = (person_id: PersonId, origin: "auto" | "manual" = "manual") => ({ person_id, grams: 100, origin });
const cook = (fixture: Household) => ({ kind: "cook" as const, recipe_id: fixture.recipe });

/** Saves my shares, one per slot in order. */
async function share(fixture: Household, ...percents: number[]) {
  const { updated_at } = await fixture.planner.getSlotShares(fixture.home);
  return fixture.planner.setSlotShares(fixture.home, { shares: percents.map((percent, at) => ({ slot_id: slotOf(fixture, at), percent })), expected_updated_at: updated_at });
}

const shown = async (fixture: Household) => (await fixture.planner.getSlotShares(fixture.home)).shares.map((row) => row.percent);

/** What the last sizing was told of my day. */
function told(fixture: Household) {
  const asked = fixture.nutrition.sized.at(-1)?.days.find((each) => each.person_id === fixture.me) ?? expect.unreachable("nothing was sized");
  return { skipped: asked.skipped_share, shares: asked.meals.map((meal) => meal.share) };
}

describe("skipping a meal (F2a)", () => {
  test("one person skips while another eats, and skipping and undoing twice change nothing more", async () => {
    const fixture = await household();
    const { me, other } = fixture;
    await add(fixture, DAY, 2, cook(fixture), [portion(other)]);
    await skip(fixture, 2, me);
    const after = await events(fixture);
    await skip(fixture, 2, me);
    expect(await events(fixture)).toBe(after);
    expect(await skipsOf(fixture)).toEqual([[slotOf(fixture, 2), me]]);

    expect((await refusal(() => skip(fixture, 2, other))).code).toBe("has_meal");
    await undo(fixture, 2, me);
    const undone = await events(fixture);
    await undo(fixture, 2, me);
    expect(await events(fixture)).toBe(undone);
    expect(await skipsOf(fixture)).toEqual([]);
  });

  test("is in a slot there is, and can be on a day gone by (F10a)", async () => {
    const fixture = await household();
    const past = { date: day("2026-03-03"), slot_id: slotOf(fixture, 0), people: [fixture.me] };
    await fixture.planner.skipMeal(fixture.home, past);
    expect((await week(fixture)).skips.map((row) => row.date)).toEqual([past.date]);
    await fixture.planner.undoSkip(fixture.home, past);
    expect((await week(fixture)).skips).toEqual([]);
    expect((await refusal(() => fixture.planner.skipMeal(fixture.home, { date: day(DAY), slot_id: newId(MealSlotId), people: [fixture.me] }))).code).toBe("slot_not_found");
  });

  test("ends when a meal is planned for the person, or they are added to one, or eat it when cooked", async () => {
    const fixture = await household();
    const { planner, home, me, other } = fixture;
    await skip(fixture, 2, me);
    const meal = await add(fixture, DAY, 2, cook(fixture), [portion(me)]);
    expect(await skipsOf(fixture)).toEqual([]);

    await planner.updateEntry(home, { id: meal, portions: [portion(other)], expected_updated_at: (await mealOf(fixture, meal)).updated_at });
    await skip(fixture, 2, me);
    await planner.updateEntry(home, { id: meal, portions: [portion(other), portion(me)], expected_updated_at: (await mealOf(fixture, meal)).updated_at });
    expect(await skipsOf(fixture)).toEqual([]);

    await planner.updateEntry(home, { id: meal, portions: [portion(other)], expected_updated_at: (await mealOf(fixture, meal)).updated_at });
    await skip(fixture, 2, me);
    await planner.markCooked(home, { entry_id: meal, cook_id: newId(CookId), recipe_id: fixture.recipe, eaten: [{ person_id: me, grams: 100 }] });
    expect(await skipsOf(fixture)).toEqual([]);
  });

  test("works without nutrition", async () => {
    const fixture = await newFixture();
    const me = fixture.world.person("Test One");
    await fixture.planner.skipMeal(fixture.home, { date: day(DAY), slot_id: slotOf(fixture, 0), people: [me] });
    expect((await week(fixture)).skips).toHaveLength(1);
  });

  test("tells nutrition what of the day is skipped, an equal part per meal without shares", async () => {
    const fixture = await household();
    const { me, planner, home, nutrition } = fixture;
    await add(fixture, DAY, 0, cook(fixture), [portion(me, "auto")]);
    await skip(fixture, 2, me);
    await week(fixture);
    expect(told(fixture)).toEqual({ skipped: 0.25, shares: [null] });

    await planner.getWeekNutrition(home, {});
    expect(nutrition.added.at(-1)?.days.map((each) => [each.date, each.meals.length, each.skipped_share, each.skipped_meals])).toEqual([[day(DAY), 1, 0.25, 1]]);

    await skip(fixture, 1, me);
    await skip(fixture, 3, me);
    await planner.removeEntry(home, { id: (await week(fixture)).meals[0]?.id ?? newId(PlanEntryId) });
    await skip(fixture, 0, me);
    await planner.getWeekNutrition(home, {});
    expect(nutrition.added.at(-1)?.days.map((each) => [each.meals.length, each.skipped_share, each.skipped_meals])).toEqual([[0, 1, 4]]);
  });

  test("by someone with nutrition off reaches no figures", async () => {
    const fixture = await household();
    await skip(fixture, 2, fixture.other);
    await fixture.planner.getWeekNutrition(fixture.home, {});
    expect(fixture.nutrition.added.at(-1)?.days).toEqual([]);
  });

  test("a meal previewed in the slot someone skips counts as not skipped", async () => {
    const fixture = await household();
    const { planner, home, me, recipe } = fixture;
    await skip(fixture, 2, me);
    await planner.previewPortions(home, { date: day(DAY), slot_id: slotOf(fixture, 2), entry_id: newId(PlanEntryId), what: { kind: "cook", recipe_id: recipe }, portions: [{ person_id: me, grams: null, origin: "auto" }] });
    expect(told(fixture)).toEqual({ skipped: 0, shares: [null] });
  });
});

describe("meal shares (F3a)", () => {
  test("are saved whole, your own, adding up to 100, and emptied again", async () => {
    const fixture = await household();
    const { planner, home, me, other, nutrition } = fixture;
    expect(await shown(fixture)).toEqual([null, null, null, null]);
    for (const last of [9, 11]) {
      expect(await refusal(() => share(fixture, 30, 30, 30, last))).toMatchObject({ code: "invalid_input", reason: "not_100" });
    }
    await share(fixture, 30, 30, 30, 10);
    const after = await events(fixture);
    // The same again needs no version.
    await planner.setSlotShares(home, { shares: [30, 30, 30, 10].map((percent, at) => ({ slot_id: slotOf(fixture, at), percent })), expected_updated_at: null });
    expect(await events(fixture)).toBe(after);
    expect((await refusal(() => planner.setSlotShares(home, { shares: [], expected_updated_at: null }))).code).toBe("changed_since_read");

    nutrition.tracking.push(other);
    expect((await planner.getSlotShares(contextFor({ person: other }))).shares.map((row) => row.percent)).toEqual([null, null, null, null]);
    nutrition.tracking.splice(nutrition.tracking.indexOf(me), 1);
    expect((await refusal(() => planner.getSlotShares(home))).code).toBe("nutrition_off");
    expect((await refusal(() => planner.setSlotShares(home, { shares: [], expected_updated_at: null }))).code).toBe("nutrition_off");
    nutrition.tracking.push(me);

    await share(fixture);
    expect(await shown(fixture)).toEqual([null, null, null, null]);
  });

  test("split a slot's share over its meals, and lower the day by the skipped slot's", async () => {
    const fixture = await household();
    const { me, other } = fixture;
    await share(fixture, 30, 30, 30, 10);
    await add(fixture, DAY, 0, cook(fixture), [portion(me, "auto")]);
    await add(fixture, DAY, 0, cook(fixture), [portion(me, "auto")]);
    await add(fixture, DAY, 3, cook(fixture), [portion(me, "auto"), portion(other)]);
    await skip(fixture, 2, me);
    await week(fixture);
    const { skipped, shares } = told(fixture);
    expect(skipped).toBe(0.3);
    expect(shares.toSorted((a, b) => Number(a) - Number(b))).toEqual([0.1, 0.15, 0.15]);
  });

  test("follow the slots the household changes", async () => {
    const fixture = await household();
    const { planner, home, me } = fixture;
    await share(fixture, 30, 30, 30, 10);
    const lunch = await add(fixture, DAY, 1, cook(fixture), [portion(me, "auto")]);
    await add(fixture, DAY, 0, cook(fixture), [portion(me, "auto")]);
    await skip(fixture, 2, me);
    const { slots, updated_at } = await planner.getSlots(home);
    const [breakfast, , , snacks] = slots;
    if (breakfast === undefined || snacks === undefined) {
      return expect.unreachable("the four slots");
    }
    const added = newId(MealSlotId);
    // Lunch and dinner go, snacks is renamed, and a slot is added.
    await planner.updateSlots(home, { slots: [breakfast, { id: snacks.id, name: "Test Supper" }, { id: added, name: "Test Late" }], expected_updated_at: updated_at });
    expect(await shown(fixture)).toEqual([75, 25, null]);
    expect((await week(fixture)).skips).toEqual([]);
    const { skipped, shares } = told(fixture);
    expect(skipped).toBe(0);
    expect(shares.toSorted((a, b) => Number(a) - Number(b))).toEqual([0, 0.75]);
    expect((await mealOf(fixture, lunch)).portions).toHaveLength(1);
    expect((await refusal(async () => planner.setSlotShares(home, { shares: [{ slot_id: fixture.slots[1] ?? added, percent: 100 }], expected_updated_at: (await planner.getSlotShares(home)).updated_at }))).code).toBe("slot_not_found");
  });

  test("leave a meal in a slot with no share unsized in the preview", async () => {
    const fixture = await household();
    const { planner, home, me, recipe } = fixture;
    await share(fixture, 50, 50, 0, 0);
    const previewed = async (slot: number) =>
      (await planner.previewPortions(home, { date: day(DAY), slot_id: slotOf(fixture, slot), entry_id: newId(PlanEntryId), what: { kind: "cook", recipe_id: recipe }, portions: [{ person_id: me, grams: null, origin: "auto" }] })).people[0]?.capable;
    expect([await previewed(0), await previewed(2)]).toEqual([true, false]);
  });
});
