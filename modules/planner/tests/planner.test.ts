// The planner's rules (F1-F5, F9, F10).
import { expect, test } from "bun:test";
import { createMemoryStorage } from "@gramstock/planner-memory/memory-storage";
import { CookId, MealSlotId, newId, PersonId, PlanDishId, PlanEntryId, RecipeTemplateId } from "@gramstock/shared/ids";
import { usualWeekStart } from "../src/defaults.ts";
import { createPlanner } from "../src/planner.ts";
import { add, contextFor, day, mealOf, newFixture, portion, refusal, week } from "./support.ts";

test("set up once: four slots in the household's language, and the country's first day of the week", async () => {
  const fixture = await newFixture();
  expect((await fixture.planner.getSlots(fixture.home)).slots.map((slot) => String(slot.name))).toEqual(["Breakfast", "Lunch", "Dinner", "Snacks"]);
  expect((await fixture.planner.getSettings(fixture.home)).week_start).toBe("mon");
  await fixture.planner.setUp({ locale: "nl-NL", country: "US" });
  expect((await fixture.planner.getSlots(fixture.home)).slots).toHaveLength(4);
  expect((await fixture.planner.getSettings(fixture.home)).week_start).toBe("mon");

  const dutch = createPlanner({ storage: createMemoryStorage(), catalog: fixture.world.catalog, identity: fixture.world.identity });
  await dutch.setUp({ locale: "nl-NL", country: "US" });
  expect((await dutch.getSlots(fixture.home)).slots.map((slot) => String(slot.name))).toEqual(["Ontbijt", "Lunch", "Avondeten", "Snacks"]);
  expect((await dutch.getSettings(fixture.home)).week_start).toBe("sun");
  expect(usualWeekStart("NL")).toBe("mon");
});

test("a week runs from its first day, which the household can change (L4)", async () => {
  const fixture = await newFixture();
  expect(await week(fixture)).toMatchObject({ start: "2026-03-02", end: "2026-03-08", today: "2026-03-04" });
  expect(await week(fixture, "2026-03-08")).toMatchObject({ start: "2026-03-02" });
  const before = await fixture.planner.getSettings(fixture.home);
  await fixture.planner.updateSettings(fixture.home, { week_start: "sun", expected_updated_at: before.updated_at });
  expect(await week(fixture, "2026-03-08")).toMatchObject({ start: "2026-03-08", end: "2026-03-14" });
  expect(await refusal(() => fixture.planner.updateSettings(fixture.home, { week_start: "sat", expected_updated_at: before.updated_at }))).toMatchObject({ code: "changed_since_read" });
});

test("today is the household's, not the server's", async () => {
  const fixture = await newFixture();
  fixture.advance(13.5 * 3_600_000);
  expect((await fixture.planner.getWeek(contextFor({ time_zone: "Europe/Amsterdam" }), {})).today).toBe(day("2026-03-05"));
  expect((await fixture.planner.getWeek(contextFor(), {})).today).toBe(day("2026-03-04"));
});

test("slots are renamed, added, ordered and removed whole; a removed one keeps its meals", async () => {
  const fixture = await newFixture();
  const person = fixture.world.person("Test One");
  const meal = await add(fixture, "2026-03-05", 3, { kind: "food", food_id: fixture.world.food("Test Bar") }, [portion(person, 50)]);
  const before = await fixture.planner.getSlots(fixture.home);
  const [breakfast, lunch, dinner] = before.slots;
  if (breakfast === undefined || lunch === undefined || dinner === undefined) {
    return expect.unreachable("four slots");
  }
  const slots = [{ id: dinner.id, name: "Test Supper" }, { id: breakfast.id, name: "Breakfast" }, { id: newId(MealSlotId), name: "Test Late" }];
  const after = await fixture.planner.updateSlots(fixture.home, { slots, expected_updated_at: before.updated_at });
  expect(after.slots.map((slot) => String(slot.name))).toEqual(["Test Supper", "Breakfast", "Test Late"]);
  expect(await fixture.planner.updateSlots(fixture.home, { slots, expected_updated_at: before.updated_at })).toEqual(after);
  expect(await refusal(() => fixture.planner.updateSlots(fixture.home, { slots: [{ id: lunch.id, name: "Test" }], expected_updated_at: before.updated_at }))).toMatchObject({ code: "changed_since_read" });
  const shown = await week(fixture);
  expect(shown.slots.map((slot) => String(slot.name))).toContain("Snacks");
  expect(shown.meals.map((row) => row.id)).toEqual([meal]);
});

test("usual portions are an organiser's to set, and cleared by null", async () => {
  const fixture = await newFixture();
  const person = fixture.world.person("Test One");
  expect(await fixture.planner.listUsualPortions(fixture.home)).toEqual([{ person_id: person, grams: null, updated_at: null }]);
  const set = await fixture.planner.setUsualPortion(fixture.home, { person_id: person, grams: 350, expected_updated_at: null });
  expect(Number(set.grams)).toBe(350_000);
  const cleared = await fixture.planner.setUsualPortion(fixture.home, { person_id: person, grams: null, expected_updated_at: set.updated_at });
  expect(cleared.grams).toBeNull();
  const member = contextFor({ role: "member" });
  expect(await refusal(() => fixture.planner.setUsualPortion(member, { person_id: person, grams: 100, expected_updated_at: null }))).toEqual({ code: "owner_only" });
  expect(await refusal(() => fixture.planner.setUsualPortion(fixture.home, { person_id: person, grams: 0, expected_updated_at: cleared.updated_at }))).toMatchObject({ code: "invalid_input" });
});

test("F4: the batch is the portions and the extra, which later meals eat from before it grows", async () => {
  const fixture = await newFixture();
  const [alex, sam] = [fixture.world.person("Test Alex"), fixture.world.person("Test Sam")];
  const chili = fixture.world.recipe("Test Chili");
  const cook = await add(fixture, "2026-03-05", 2, { kind: "cook", recipe_id: chili, extra_g: 200 }, [portion(alex, 400), portion(sam, 300)]);
  const source = await mealOf(fixture, cook);
  expect(Number(source.batch_g)).toBe(900_000);
  if (source.dish_id === null) {
    return expect.unreachable("a cook has a dish");
  }
  // The leftovers are eaten the next week.
  const later = await add(fixture, "2026-03-09", 1, { kind: "from_batch", batch_dish_id: source.dish_id }, [portion(alex, 100)]);
  // 100 of the 200 extra.
  expect(await mealOf(fixture, cook)).toMatchObject({ batch_g: 900_000, later_g: 100_000, extra_g: 200_000 });
  const left = async () => (await fixture.planner.listBatches(fixture.home, { date: day("2026-03-10"), slot_id: source.slot_id })).map((row) => Number(row.left_g));
  expect(await left()).toEqual([100_000]);
  const second = await add(fixture, "2026-03-10", 1, { kind: "from_batch", batch_dish_id: source.dish_id }, [portion(sam, 150)]);
  // 250 eaten later, 50 more than was kept.
  expect(await mealOf(fixture, cook)).toMatchObject({ batch_g: 950_000, later_g: 250_000 });
  // Later meals eat more than the extra: nothing is left, never less than nothing.
  expect(await left()).toEqual([0]);
  await fixture.planner.removeEntry(fixture.home, { id: second });
  expect(await mealOf(fixture, later, "2026-03-09")).toMatchObject({ kind: "from_batch", batch_date: "2026-03-05", label: { name: "Test Chili" }, batch_g: null, missing: null });
  expect(await refusal(() => fixture.planner.removeEntry(fixture.home, { id: cook }))).toEqual({ code: "batch_in_use", entry_ids: [later] });
  await fixture.planner.removeEntry(fixture.home, { id: later });
  await fixture.planner.removeEntry(fixture.home, { id: cook });
  await fixture.planner.removeEntry(fixture.home, { id: cook });
  expect((await week(fixture)).meals).toEqual([]);
});

test("F5: leftovers are eaten after the batch, from one cooked in the week before", async () => {
  const fixture = await newFixture();
  const person = fixture.world.person("Test One");
  const cook = await add(fixture, "2026-03-06", 2, { kind: "cook", recipe_id: fixture.world.recipe("Test Soup") }, [portion(person, 300)]);
  const dish = (await mealOf(fixture, cook)).dish_id ?? expect.unreachable("a dish");
  const eat = (date: string, slot: number) => refusal(() => add(fixture, date, slot, { kind: "from_batch", batch_dish_id: dish }, [portion(person, 100)]));
  expect(await eat("2026-03-05", 2)).toMatchObject({ code: "batch_not_earlier" });
  expect(await eat("2026-03-06", 2)).toMatchObject({ code: "batch_not_earlier" });
  expect(await eat("2026-03-06", 1)).toMatchObject({ code: "batch_not_earlier" });
  expect(await refusal(() => add(fixture, "2026-03-07", 1, { kind: "from_batch", batch_dish_id: newId(PlanDishId) }, [portion(person, 100)]))).toMatchObject({ code: "batch_not_found" });
  const batches = (date: string, slot: number) => fixture.planner.listBatches(fixture.home, { date: day(date), slot_id: fixture.slots[slot] ?? expect.unreachable("slot") });
  expect((await batches("2026-03-06", 3)).map((row) => row.dish_id)).toEqual([dish]);
  expect(await batches("2026-03-06", 2)).toEqual([]);
  expect((await batches("2026-03-13", 0)).map((row) => row.dish_id)).toEqual([dish]);
  expect(await batches("2026-03-14", 0)).toEqual([]);
});

test("adding is repeat-safe, and needs a person, a recipe or food, a slot and a day still to come", async () => {
  const fixture = await newFixture();
  const person = fixture.world.person("Test One");
  const food = fixture.world.food("Test Bar");
  const id = newId(PlanEntryId);
  const input = { id, date: day("2026-03-04"), slot_id: fixture.slots[0] ?? expect.unreachable("slot"), what: { kind: "food" as const, food_id: food }, portions: [portion(person, 50)] };
  await fixture.planner.addEntry(fixture.home, input);
  await fixture.planner.addEntry(fixture.home, input);
  expect((await week(fixture)).meals).toHaveLength(1);
  expect(await refusal(() => fixture.planner.addEntry(fixture.home, { ...input, portions: [portion(person, 60)] }))).toEqual({ code: "id_in_use", id });
  const other = { ...input, id: newId(PlanEntryId) };
  expect(await refusal(() => fixture.planner.addEntry(fixture.home, { ...other, date: day("2026-03-03") }))).toEqual({ code: "day_past" });
  expect(await refusal(() => fixture.planner.addEntry(fixture.home, { ...other, slot_id: newId(MealSlotId) }))).toMatchObject({ code: "slot_not_found" });
  expect(await refusal(() => fixture.planner.addEntry(fixture.home, { ...other, portions: [portion(contextFor().person, 50)] }))).toMatchObject({ code: "person_not_found" });
  expect(await refusal(() => fixture.planner.addEntry(fixture.home, { ...other, portions: [] }))).toMatchObject({ code: "invalid_input" });
  expect(await refusal(() => fixture.planner.addEntry(contextFor({ permissions: ["planner:read"] }), other))).toEqual({ code: "permission_denied", permission: "planner:write" });
  // A repeat still succeeds the day after.
  fixture.advance(86_400_000);
  await fixture.planner.addEntry(fixture.home, input);
});

test("who eats and how much is changed against the version read; a past day isn't", async () => {
  const fixture = await newFixture();
  const [alex, sam] = [fixture.world.person("Test Alex"), fixture.world.person("Test Sam")];
  const id = await add(fixture, "2026-03-05", 2, { kind: "cook", recipe_id: fixture.world.recipe("Test Stew") }, [portion(alex, 400)]);
  const read = await mealOf(fixture, id);
  const change = { id, portions: [portion(alex, 400), portion(sam, 200)], extra_g: 100, expected_updated_at: read.updated_at };
  await fixture.planner.updateEntry(fixture.home, change);
  await fixture.planner.updateEntry(fixture.home, change);
  expect(Number((await mealOf(fixture, id)).batch_g)).toBe(700_000);
  expect(await refusal(() => fixture.planner.updateEntry(fixture.home, { ...change, extra_g: 0 }))).toMatchObject({ code: "changed_since_read" });
  fixture.advance(2 * 86_400_000);
  expect(await refusal(() => fixture.planner.updateEntry(fixture.home, { ...change, extra_g: 0 }))).toEqual({ code: "day_past" });
  expect(await refusal(() => fixture.planner.removeEntry(fixture.home, { id }))).toEqual({ code: "day_past" });
});

test("a removed person drops out of meals to come, not out of past ones", async () => {
  const fixture = await newFixture();
  const [alex, sam] = [fixture.world.person("Test Alex"), fixture.world.person("Test Sam")];
  const soup = fixture.world.recipe("Test Soup");
  const past = await add(fixture, "2026-03-04", 1, { kind: "cook", recipe_id: soup }, [portion(alex, 300), portion(sam, 200)]);
  const coming = await add(fixture, "2026-03-05", 1, { kind: "cook", recipe_id: soup }, [portion(alex, 300), portion(sam, 200)]);
  fixture.advance(86_400_000);
  fixture.world.remove(sam);
  expect(Number((await mealOf(fixture, past)).batch_g)).toBe(500_000);
  expect((await mealOf(fixture, coming)).portions.map((row) => row.person_id)).toEqual([alex]);
  expect(Number((await mealOf(fixture, coming)).batch_g)).toBe(300_000);
});

test("F9: meals from today on are checked in the order they are eaten, earlier weeks first", async () => {
  const fixture = await newFixture();
  const person = fixture.world.person("Test One");
  const rice = fixture.world.food("Test Rice");
  const next = await add(fixture, "2026-03-10", 0, { kind: "food", food_id: rice }, [portion(person, 100)]);
  const dinner = await add(fixture, "2026-03-04", 2, { kind: "cook", recipe_id: fixture.world.recipe("Test Stew"), extra_g: 100 }, [portion(person, 400)]);
  const breakfast = await add(fixture, "2026-03-04", 0, { kind: "food", food_id: rice }, [portion(person, 80)]);
  fixture.world.short.set(next, [rice]);
  const meal = await mealOf(fixture, next, "2026-03-10");
  expect(meal.missing).toEqual([{ food_id: rice, name: "Test Rice" }]);
  expect(fixture.world.checked.map((row) => row.id)).toEqual([breakfast, dinner, next]);
  expect(fixture.world.checked.map((row) => row.what)).toMatchObject([{ amount: 80 }, { target_g: 500 }, { amount: 100 }]);
  fixture.advance(14 * 86_400_000);
  expect((await mealOf(fixture, next, "2026-03-10")).missing).toBeNull();
});

test("every change publishes its event, and a repeat none", async () => {
  const fixture = await newFixture();
  const person = fixture.world.person("Test One");
  const types = async () => (await fixture.planner.listEvents(fixture.home, { after: null })).map((event) => [event.type, String(event.subject)]);
  expect(await types()).toEqual([["planner.settings.changed", "household"]]);
  const id = await add(fixture, "2026-03-05", 0, { kind: "food", food_id: fixture.world.food("Test Bar") }, [portion(person, 50)]);
  const read = await mealOf(fixture, id);
  await fixture.planner.updateEntry(fixture.home, { id, portions: [portion(person, 60)], expected_updated_at: read.updated_at });
  await fixture.planner.updateEntry(fixture.home, { id, portions: [portion(person, 60)], expected_updated_at: read.updated_at });
  await fixture.planner.removeEntry(fixture.home, { id });
  await fixture.planner.removeEntry(fixture.home, { id });
  await fixture.planner.setUsualPortion(fixture.home, { person_id: person, grams: 100, expected_updated_at: null });
  expect((await types()).slice(1)).toEqual([
    ["planner.day.changed", "2026-03-05"],
    ["planner.day.changed", "2026-03-05"],
    ["planner.day.changed", "2026-03-05"],
    ["planner.settings.changed", "household"],
  ]);
});

test("F8, F8a: a meal is marked cooked with who ate, once, and unmarked", async () => {
  const fixture = await newFixture();
  const { planner, world, home } = fixture;
  const [ana, bo] = [world.person("Test Ana"), world.person("Test Bo")];
  const recipe = world.recipe("Test Chili");
  const entry_id = await add(fixture, "2026-03-04", 2, { kind: "cook", recipe_id: recipe }, [portion(ana, 300)]);
  const cook_id = newId(CookId);
  const input = { entry_id, cook_id, recipe_id: recipe, eaten: [{ person_id: ana, grams: 300 }, { person_id: bo, grams: 200 }] };

  expect((await refusal(() => planner.checkCooked(home, { ...input, recipe_id: world.recipe("Test Other") }))).code).toBe("wrong_meal");
  await planner.checkCooked(home, input);
  expect((await mealOf(fixture, entry_id)).done).toBe(false);
  await planner.markCooked(home, input);
  const cooked = await mealOf(fixture, entry_id);
  expect([cooked.done, cooked.cook_id]).toEqual([true, cook_id]);
  expect(cooked.portions.map((row) => [row.person_id, row.origin, Number(row.grams)])).toEqual([[ana, "manual", 300_000], [bo, "manual", 200_000]]);
  await planner.markCooked(home, input);
  expect((await mealOf(fixture, entry_id)).updated_at).toBe(cooked.updated_at);
  expect((await refusal(() => planner.checkCooked(home, { ...input, cook_id: newId(CookId) }))).code).toBe("entry_done");

  // F5: what is still free is what was made, less what was eaten then and what other meals take.
  world.cooks.set(cook_id, 1_200_000);
  const dish_id = cooked.dish_id ?? expect.unreachable("no dish");
  await add(fixture, "2026-03-05", 1, { kind: "from_batch", batch_dish_id: dish_id }, [portion(bo, 100)]);
  const [batch] = await planner.listBatches(home, { date: day("2026-03-06"), slot_id: fixture.slots[1] ?? expect.unreachable("no slot") });
  expect(Number(batch?.left_g)).toBe(600_000);

  await planner.unmarkCooked(home, { cook_id });
  await planner.unmarkCooked(home, { cook_id });
  const undone = await mealOf(fixture, entry_id);
  expect([undone.done, undone.cook_id, undone.portions.length]).toEqual([false, null, 2]);
});

test("F8, F8a: a food or leftovers are marked eaten, leftovers once their batch is cooked", async () => {
  const fixture = await newFixture();
  const { planner, world, home } = fixture;
  const ana = world.person("Test Ana");
  const recipe = world.recipe("Test Chili");
  const chocolate = world.food("Test Chocolate");
  const source = await add(fixture, "2026-03-04", 1, { kind: "cook", recipe_id: recipe }, [portion(ana, 300)]);
  const dish_id = (await mealOf(fixture, source)).dish_id ?? expect.unreachable("no dish");
  const leftovers = await add(fixture, "2026-03-05", 1, { kind: "from_batch", batch_dish_id: dish_id }, [portion(ana, 250)]);
  const food = await add(fixture, "2026-03-04", 3, { kind: "food", food_id: chocolate }, [portion(ana, 30)]);
  const eaten_id = newId(CookId);

  expect((await refusal(() => planner.planEaten(home, { entry_id: leftovers, eaten_id }))).code).toBe("batch_not_cooked");
  expect((await refusal(() => planner.planEaten(home, { entry_id: source, eaten_id }))).code).toBe("wrong_meal");
  const cook_id = newId(CookId);
  await planner.markCooked(home, { entry_id: source, cook_id, recipe_id: recipe, eaten: [] });
  expect(await planner.planEaten(home, { entry_id: leftovers, eaten_id })).toEqual({ food_id: world.recipes.get(recipe)?.output_food_id ?? expect.unreachable("no recipe"), amount: 250 });
  expect(await planner.planEaten(home, { entry_id: food, eaten_id })).toEqual({ food_id: chocolate, amount: 30 });

  await planner.markEaten(home, { entry_id: food, eaten_id });
  await planner.markEaten(home, { entry_id: food, eaten_id });
  expect((await mealOf(fixture, food)).done).toBe(true);
  expect(await planner.eatenAs(home, { id: food })).toBe(eaten_id);
  expect(await planner.planEaten(home, { entry_id: food, eaten_id })).toBeNull();
  expect((await refusal(() => planner.planEaten(home, { entry_id: food, eaten_id: newId(CookId) }))).code).toBe("entry_done");

  await planner.unmarkEaten(home, { entry_id: food, eaten_id: newId(CookId) });
  expect((await mealOf(fixture, food)).done).toBe(true);
  await planner.unmarkEaten(home, { entry_id: food, eaten_id });
  expect([(await mealOf(fixture, food)).done, await planner.eatenAs(home, { id: food })]).toEqual([false, null]);
});

test("F14: a template is filled for a meal after those before it, done ones and leftovers left out", async () => {
  const fixture = await newFixture();
  const { planner, world, home } = fixture;
  const [one, two] = [world.person("Test One"), world.person("Test Two")];
  const [stew, bar] = [world.recipe("Test Stew"), world.food("Test Bar")];
  const earlier = await add(fixture, "2026-03-05", 2, { kind: "cook", recipe_id: stew }, [portion(one, 300)]);
  const snack = await add(fixture, "2026-03-06", 1, { kind: "food", food_id: bar }, [portion(one, 50)]);
  const sameSlot = await add(fixture, "2026-03-06", 2, { kind: "food", food_id: bar }, [portion(two, 20)]);
  const { dish_id } = await mealOf(fixture, earlier);
  await add(fixture, "2026-03-06", 0, { kind: "from_batch", batch_dish_id: dish_id ?? expect.unreachable("a dish") }, [portion(one, 100)]);
  await add(fixture, "2026-03-06", 3, { kind: "food", food_id: bar }, [portion(one, 70)]);
  await add(fixture, "2026-03-07", 0, { kind: "food", food_id: bar }, [portion(one, 80)]);
  const eaten = await add(fixture, "2026-03-05", 0, { kind: "food", food_id: bar }, [portion(one, 10)]);
  await planner.markEaten(home, { entry_id: eaten, eaten_id: newId(CookId) });

  const template_id = newId(RecipeTemplateId);
  const place = { date: day("2026-03-06"), slot_id: fixture.slots[2] ?? expect.unreachable("dinner"), people: [one, two] };
  await planner.suggestBowl(home, { ...place, template_id });
  expect(world.filled).toMatchObject({ template_id, on: "2026-03-06", people: 2 });
  // The leftovers are 100 g more of the stew's batch.
  expect(world.filled?.before.map((meal) => [meal.id, meal.what.kind === "food" ? meal.what.amount : meal.what.target_g])).toEqual([[earlier, 400], [snack, 50], [sameSlot, 20]]);

  const refused = (changes: object) => refusal(() => planner.suggestBowl(home, { ...place, template_id, ...changes }));
  expect(await refused({ date: day("2026-03-03") })).toEqual({ code: "day_past" });
  // F15: the check for a day gone by takes only such a day.
  await planner.checkPastPlace(home, { ...place, date: day("2026-03-03") });
  expect(await refusal(() => planner.checkPastPlace(home, place))).toEqual({ code: "day_not_past" });
  const stranger = newId(PersonId);
  expect(await refused({ people: [stranger] })).toEqual({ code: "person_not_found", person_id: stranger });
  const slot_id = newId(MealSlotId);
  expect(await refused({ slot_id })).toEqual({ code: "slot_not_found", slot_id });
  expect(await refusal(() => planner.checkPlace(home, { ...place, slot_id }))).toEqual({ code: "slot_not_found", slot_id });
  world.refuse = true;
  expect(await refused({})).toEqual({ code: "recipes_refused", refusal: { code: "template_archived", template_id } });
});

test("E9a: a meal that cooks an unconverted recipe says so", async () => {
  const fixture = await newFixture();
  const person = fixture.world.person("Test One");
  const [pasted, typed] = [fixture.world.recipe("Test Bread"), fixture.world.recipe("Test Stew")];
  const recipe = fixture.world.recipes.get(pasted) ?? expect.unreachable("no recipe");
  fixture.world.recipes.set(pasted, { ...recipe, unconverted: true });
  const first = await add(fixture, "2026-03-04", 1, { kind: "cook", recipe_id: pasted, extra_g: 0 }, [portion(person, 200)]);
  const second = await add(fixture, "2026-03-04", 2, { kind: "cook", recipe_id: typed, extra_g: 0 }, [portion(person, 200)]);
  expect((await mealOf(fixture, first)).unconverted).toBe(true);
  expect((await mealOf(fixture, second)).unconverted).toBe(false);
});

test("E9c: a meal that cooks an AI recipe nobody has verified says so", async () => {
  const fixture = await newFixture();
  const person = fixture.world.person("Test One");
  const id = fixture.world.recipe("Test Bread");
  const recipe = fixture.world.recipes.get(id) ?? expect.unreachable("no recipe");
  fixture.world.recipes.set(id, { ...recipe, unverified: true });
  const meal = await add(fixture, "2026-03-04", 1, { kind: "cook", recipe_id: id, extra_g: 0 }, [portion(person, 200)]);
  expect(await mealOf(fixture, meal)).toMatchObject({ unverified: true, unconverted: false });
});
