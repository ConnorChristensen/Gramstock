import { describe, expect, test } from "bun:test";
import { matchRules } from "../src/calc/groups.ts";
import { MATCH_RULES } from "../src/data/food-group-matches.ts";
import { newFixture, refusal, turnOn } from "./support.ts";

async function on() {
  const fixture = newFixture();
  await turnOn(fixture);
  const get = (food_id: Parameters<typeof fixture.nutrition.getFoodGroup>[1]["food_id"]) => fixture.nutrition.getFoodGroup(fixture.home, { food_id });
  const set = async (food_id: Parameters<typeof get>[0], in_group: boolean) =>
    fixture.nutrition.setFoodGroup(fixture.home, { food_id, in_group, expected_updated_at: (await get(food_id)).updated_at });
  return { ...fixture, get, set };
}

describe("the match rules (I3)", () => {
  test("fruit and vegetables by category, never potatoes or juice", () => {
    expect(matchRules(["en:plant-based-foods", "en:fruits"], MATCH_RULES)).toBe(true);
    expect(matchRules(["en:vegetables", "en:root-vegetables", "en:sweet-potatoes"], MATCH_RULES)).toBe(false);
    expect(matchRules(["en:fruits", "en:fruit-juices"], MATCH_RULES)).toBe(false);
    expect(matchRules(["en:breads"], MATCH_RULES)).toBeNull();
  });
});

describe("food groups (I3)", () => {
  test("a rule's guess is unconfirmed, and a removed one stays removed", async () => {
    const { world, get, set } = await on();
    const apple = world.food("Test apple");
    world.categories.set(apple, ["en:fruits"]);
    expect(await get(apple)).toMatchObject({ in_group: true, basis: "rule", updated_at: null });
    expect(await set(apple, false)).toMatchObject({ in_group: false, basis: "own" });
    expect(await get(apple)).toMatchObject({ in_group: false, basis: "own" });
  });

  test("a category's answer flows down, and the food's own beats it", async () => {
    const { world, get, set } = await on();
    const vegetables = world.food("Test vegetables", { kind: "category" });
    const leek = world.food("Test leek");
    world.put(vegetables, leek);
    expect(await get(leek)).toMatchObject({ in_group: false, basis: "none" });
    await set(vegetables, true);
    expect(await get(leek)).toMatchObject({ in_group: true, basis: "category", from: vegetables });
    await set(leek, false);
    expect(await get(leek)).toMatchObject({ in_group: false, basis: "own" });
  });

  test("categories that disagree give no answer until one is picked or the food has its own", async () => {
    const { world, get, set } = await on();
    const [yes, no] = [world.food("Test yes", { kind: "category" }), world.food("Test no", { kind: "category" })];
    const food = world.food("Test mix");
    world.put(yes, food);
    world.put(no, food);
    await set(yes, true);
    await set(no, false);
    expect(await get(food)).toMatchObject({ in_group: null, basis: "conflict" });
    world.choices.set(food, yes);
    expect(await get(food)).toMatchObject({ in_group: true, basis: "category", from: yes });
  });

  test("a deleted category passes nothing on (B18)", async () => {
    const { world, get, set } = await on();
    const category = world.food("Test gone", { kind: "category" });
    const food = world.food("Test inside");
    world.put(category, food);
    await set(category, true);
    world.archive(category);
    expect(await get(food)).toMatchObject({ basis: "none" });
  });

  test("clearing an answer goes back to the guess; a stale save is refused", async () => {
    const { nutrition, home, world, set, get } = await on();
    const apple = world.food("Test apple");
    world.categories.set(apple, ["en:fruits"]);
    const saved = await set(apple, false);
    expect((await refusal(() => nutrition.setFoodGroup(home, { food_id: apple, in_group: true, expected_updated_at: null }))).code).toBe("changed_since_read");
    await nutrition.clearFoodGroup(home, { food_id: apple, expected_updated_at: saved.updated_at });
    expect(await get(apple)).toMatchObject({ in_group: true, basis: "rule" });
    expect((await nutrition.listEvents(home, {})).filter((event) => event.type === "nutrition.food_group.changed")).toHaveLength(2);
  });

  test("a dish takes no answer, and unconfirmed guesses are listed with the data gaps", async () => {
    const { nutrition, home, world, set } = await on();
    const dish = world.food("Test dish", { prepared: true });
    expect((await refusal(() => nutrition.getFoodGroup(home, { food_id: dish }))).code).toBe("food_is_dish");
    const [apple, pear, chips] = [world.food("Test apple"), world.food("Test pear"), world.food("Test chips")];
    world.categories.set(apple, ["en:fruits"]);
    world.categories.set(pear, ["en:fruits"]);
    world.categories.set(chips, ["en:potatoes"]);
    await set(pear, true);
    expect((await nutrition.listGaps(home)).unconfirmed).toEqual([apple]);
  });
});
