// A cooked batch keeps the figures it had when it was cooked (E4, D12).
import { expect, test } from "bun:test";
import { CookId, FoodId, newId, PlanEntryId, RecipeId } from "@gramstock/shared/ids";
import { newFixture, turnOn } from "./support.ts";
import type { Fixture } from "./support.ts";

const DATE = "2026-03-04";

async function values(fixture: Fixture, food_id: FoodId, per100: Partial<Record<"energy_kcal" | "protein", number>>) {
  const { updated_at } = await fixture.nutrition.getFoodValues(fixture.home, { food_id });
  await fixture.nutrition.setFoodValues(fixture.home, {
    food_id,
    values: (["energy_kcal", "protein"] as const).flatMap((code) => (per100[code] === undefined ? [] : [{ code, per_100: per100[code], source: "label" as const }])),
    expected_updated_at: updated_at,
  });
}

/** 100 g of a meal from this batch. */
async function eaten(fixture: Fixture, cook_id: CookId, recipe_id: RecipeId) {
  const totals = await fixture.nutrition.totals(fixture.home, {
    days: [{ person_id: fixture.home.person, date: DATE, meals: [{ entry_id: newId(PlanEntryId), served: { kind: "cook", cook_id, recipe_id }, grams: 100 }] }],
  });
  return { day: totals.days[0], week: totals.weeks[0] };
}

async function kitchen() {
  const fixture = newFixture();
  await turnOn(fixture);
  const beans = fixture.world.food("Test beans");
  const made = fixture.world.recipe("Test chili", [[beans, 500]]);
  await values(fixture, beans, { energy_kcal: 100 });
  return { fixture, beans, ...made };
}

test("E4: a batch keeps its values when a food changes; one with none saved follows the recipe", async () => {
  const { fixture, beans, id, dish } = await kitchen();
  const cook = newId(CookId);
  const nutrition = await fixture.nutrition.prepareCook(fixture.home, { recipe_id: id });
  await fixture.nutrition.saveCook(fixture.home, { cook_id: cook, nutrition });
  await values(fixture, beans, { energy_kcal: 300, protein: 5 });

  const { day, week } = await eaten(fixture, cook, id);
  expect(day?.values.energy_kcal).toEqual({ status: "known", range: { min: 100, avg: 100, max: 100 } });
  expect(day?.values.protein).toEqual({ status: "unknown", missing: [beans] });
  expect(week?.estimated).toEqual([dish]);
  expect((await eaten(fixture, newId(CookId), id)).day?.values.energy_kcal).toEqual({ status: "known", range: { min: 300, avg: 300, max: 300 } });
});

test("E2: the finished weight the cook sets replaces the estimate", async () => {
  const { fixture, id } = await kitchen();
  const cook = newId(CookId);
  const nutrition = await fixture.nutrition.prepareCook(fixture.home, { recipe_id: id, finished_weight_g: 400 });
  expect(nutrition.weight_estimated).toBe(false);
  await fixture.nutrition.saveCook(fixture.home, { cook_id: cook, nutrition });
  const { day, week } = await eaten(fixture, cook, id);
  expect(day?.values.energy_kcal).toEqual({ status: "known", range: { min: 125, avg: 125, max: 125 } });
  expect(week?.estimated).toEqual([]);
});

test("E4: a batch's values come from what was used, over what was made, and the recipe keeps its own", async () => {
  const { fixture, id } = await kitchen();
  const pork = fixture.world.food("Test Pork");
  await values(fixture, pork, { energy_kcal: 200 });
  const cook = newId(CookId);
  // 500 g of pork in place of the beans, cooked down to 250 g.
  const nutrition = await fixture.nutrition.prepareCook(fixture.home, { recipe_id: id, used: { lines: [{ food_id: pork, amount: 500 }], made_g: 250 } });
  await fixture.nutrition.saveCook(fixture.home, { cook_id: cook, nutrition });
  expect((await eaten(fixture, cook, id)).day?.values.energy_kcal).toEqual({ status: "known", range: { min: 400, avg: 400, max: 400 } });
  expect((await eaten(fixture, newId(CookId), id)).day?.values.energy_kcal).toEqual({ status: "known", range: { min: 100, avg: 100, max: 100 } });
});

test("E6: a batch nothing was said to go into has no figures, not zeros", async () => {
  const { fixture, id } = await kitchen();
  const nutrition = await fixture.nutrition.prepareCook(fixture.home, { recipe_id: id, used: { lines: [], made_g: 250 } });
  const cook = newId(CookId);
  await fixture.nutrition.saveCook(fixture.home, { cook_id: cook, nutrition });
  expect((await eaten(fixture, cook, id)).day?.values.energy_kcal.status).toBe("unknown");
});

test("D12: what is known in part stays so, and a generic ingredient keeps its range and its cause", async () => {
  const fixture = newFixture();
  await turnOn(fixture);
  const [beans, low, high, salt] = [fixture.world.food("Test beans", { kind: "category" }), fixture.world.food("Test beans A"), fixture.world.food("Test beans B"), fixture.world.food("Test salt")];
  fixture.world.put(beans, low, high);
  await values(fixture, low, { energy_kcal: 100 });
  await values(fixture, high, { energy_kcal: 200 });
  const { id } = fixture.world.recipe("Test chili", [[beans, 100], [salt, 100]]);
  const cook = newId(CookId);
  await fixture.nutrition.saveCook(fixture.home, { cook_id: cook, nutrition: await fixture.nutrition.prepareCook(fixture.home, { recipe_id: id }) });
  fixture.world.members.set(beans, []);

  const { day, week } = await eaten(fixture, cook, id);
  expect(day?.values.energy_kcal).toEqual({ status: "at_least", range: { min: 50, avg: 75, max: 100 }, missing: [salt] });
  expect(day?.accuracy.generic).toEqual([beans]);
  expect(week?.ranged_by.map((cause) => [cause.food_id, cause.adds.energy_kcal])).toEqual([[beans, 50]]);
});

test("saving again keeps the first values, removing twice is fine, and each change is one event", async () => {
  const { fixture, beans, id } = await kitchen();
  const cook = newId(CookId);
  await fixture.nutrition.saveCook(fixture.home, { cook_id: cook, nutrition: await fixture.nutrition.prepareCook(fixture.home, { recipe_id: id }) });
  await values(fixture, beans, { energy_kcal: 300 });
  await fixture.nutrition.saveCook(fixture.home, { cook_id: cook, nutrition: await fixture.nutrition.prepareCook(fixture.home, { recipe_id: id }) });
  expect((await eaten(fixture, cook, id)).day?.values.energy_kcal).toMatchObject({ range: { avg: 100 } });

  await fixture.nutrition.removeCook(fixture.home, { cook_id: cook });
  await fixture.nutrition.removeCook(fixture.home, { cook_id: cook });
  expect((await eaten(fixture, cook, id)).day?.values.energy_kcal).toMatchObject({ range: { avg: 300 } });
  const events = await fixture.nutrition.listEvents(fixture.home, {});
  expect(events.filter((event) => event.type === "nutrition.cook_values.changed").map((event) => event.subject)).toEqual([cook, cook]);
});

test("a batch cooked while nobody has nutrition on keeps its values too", async () => {
  const fixture = newFixture();
  const { id } = fixture.world.recipe("Test chili", [[fixture.world.food("Test beans"), 500]]);
  await fixture.nutrition.saveCook(fixture.home, { cook_id: newId(CookId), nutrition: await fixture.nutrition.prepareCook(fixture.home, { recipe_id: id }) });
});

test("a dish used in another recipe counts with its recipe's live values, whatever its batches kept", async () => {
  const { fixture, beans, id, dish } = await kitchen();
  await fixture.nutrition.saveCook(fixture.home, { cook_id: newId(CookId), nutrition: await fixture.nutrition.prepareCook(fixture.home, { recipe_id: id }) });
  const outer = fixture.world.recipe("Test wrap", [[dish, 100]]);
  await values(fixture, beans, { energy_kcal: 300 });
  expect((await fixture.nutrition.getRecipeNutrition(fixture.home, { recipe_id: outer.id })).values.energy_kcal).toMatchObject({ range: { avg: 300 } });
});
