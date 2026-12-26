import { describe, expect, test } from "bun:test";
import { LocalDate } from "@gramstock/shared/dates";
import { contextFor, newFixture, refusal, turnOn } from "./support.ts";

const DAY = 86_400_000;
const targets = [
  { code: "energy_kcal", amount: 2000 },
  { code: "protein", amount: 100 },
] as const;
const percents = { on_target_percent: 10, close_percent: 20 };

async function on() {
  const fixture = newFixture();
  await turnOn(fixture);
  const save = async (input: { targets?: readonly { code: "energy_kcal" | "protein" | "carbohydrate" | "fat"; amount: number }[]; on_target_percent?: number; close_percent?: number } = {}) => {
    const { updated_at } = await fixture.nutrition.getSettings(fixture.home);
    return fixture.nutrition.setTargets(fixture.home, { ...percents, ...input, targets: [...(input.targets ?? targets)], expected_updated_at: updated_at });
  };
  const get = (date: string | null = null) => fixture.nutrition.getTargets(fixture.home, { person_id: fixture.home.person, on: date === null ? null : LocalDate.parse(date) });
  return { ...fixture, save, get };
}

describe("targets (I1)", () => {
  test("someone who never changed the percentages has 10 and 20", async () => {
    const { get } = await on();
    expect(await get()).toMatchObject({ targets: [], on_target_percent: 10, close_percent: 20 });
  });

  test("a changed target applies from today, and yesterday keeps the old one", async () => {
    const { save, get, advance } = await on();
    await save();
    advance(DAY);
    await save({ targets: [{ code: "energy_kcal", amount: 1800 }] });
    expect((await get()).targets).toEqual([{ code: "energy_kcal", kind: "target", amount: 1800 }]);
    expect((await get("2026-03-04")).targets.map((target) => target.amount)).toEqual([2000, 100]);
    expect((await get("2026-03-03")).targets).toEqual([]);
  });

  test("a second change on the same day replaces the first", async () => {
    const { save, get } = await on();
    await save();
    await save({ targets: [{ code: "energy_kcal", amount: 1500.5 }] });
    expect((await get()).targets).toEqual([{ code: "energy_kcal", kind: "target", amount: 1500.5 }]);
  });

  test("percentages out of range, not whole, or close not above on target are refused", async () => {
    const { save } = await on();
    for (const bad of [{ on_target_percent: 0 }, { close_percent: 100 }, { on_target_percent: 10.5 }, { close_percent: 10 }, { targets: [{ code: "fat" as const, amount: 0 }] }, { targets: [{ code: "fat" as const, amount: 1.0001 }] }]) {
      expect((await refusal(() => save(bad))).code).toBe("invalid_input");
    }
  });

  test("a save over a newer one is refused, and the same again isn't", async () => {
    const { nutrition, home, save } = await on();
    const before = (await nutrition.getSettings(home)).updated_at;
    await save();
    const input = { targets: [...targets], ...percents, expected_updated_at: before };
    expect((await nutrition.setTargets(home, input)).targets).toHaveLength(2);
    expect((await refusal(() => nutrition.setTargets(home, { ...input, close_percent: 30 }))).code).toBe("changed_since_read");
  });

  test("nutrition off sees and sets nothing, and someone off shows nothing (A4)", async () => {
    const fixture = await on();
    const other = contextFor({ person: fixture.world.person("Test Two") });
    await fixture.save();
    expect((await refusal(() => fixture.nutrition.getTargets(other, { person_id: fixture.home.person }))).code).toBe("nutrition_off");
    expect((await refusal(() => fixture.nutrition.setTargets(other, { targets: [], ...percents, expected_updated_at: null }))).code).toBe("nutrition_off");
    expect((await refusal(() => fixture.nutrition.getTargets(fixture.home, { person_id: other.person }))).code).toBe("person_not_found");
  });
});
