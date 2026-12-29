import { describe, expect, test } from "bun:test";
import { createMemoryStorage } from "@gramstock/nutrition-memory/memory-storage";
import { PersonSettingsRecord } from "@gramstock/nutrition-contract/records";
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
  const save = async (input: { limits?: { code: "salt" | "saturated_fat" | "fat" | "fibre" | "fruit_veg" | "sugars"; amount: number }[]; targets?: readonly { code: "energy_kcal" | "protein" | "carbohydrate" | "fat"; amount: number }[]; on_target_percent?: number; close_percent?: number } = {}) => {
    const { updated_at } = await fixture.nutrition.getSettings(fixture.home);
    return fixture.nutrition.setTargets(fixture.home, { ...percents, ...input, targets: [...(input.targets ?? targets)], expected_updated_at: updated_at });
  };
  const get = (date: string | null = null) => fixture.nutrition.getTargets(fixture.home, { person_id: fixture.home.person, on: date === null ? null : LocalDate.parse(date) });
  return { ...fixture, save, get };
}

const guideline = [
  { code: "salt", amount: 5 },
  { code: "saturated_fat", amount: 10 },
  { code: "fat", amount: 30 },
  { code: "fibre", amount: 25 },
  { code: "fruit_veg", amount: 400 },
] as const;

describe("limits and minima (I1, I2)", () => {
  test("turning nutrition on fills in the guideline's, and sugars stays empty", async () => {
    const { get } = await on();
    expect((await get()).limits).toEqual([...guideline]);
  });

  test("a change applies from today, and an emptied box stays empty", async () => {
    const { save, get, advance, nutrition, home } = await on();
    advance(DAY);
    await save({ limits: [{ code: "salt", amount: 6 }, { code: "sugars", amount: 50 }] });
    expect((await get()).limits).toEqual([{ code: "salt", amount: 6 }, { code: "sugars", amount: 50 }]);
    expect((await get("2026-03-04")).limits).toEqual([...guideline]);
    await nutrition.fillGuidelines(home);
    await nutrition.updateSettings(home, { tracking: false, expected_updated_at: (await nutrition.getSettings(home)).updated_at });
    await turnOn({ nutrition, home, world: newFixture().world, advance });
    expect((await get()).limits).toEqual([{ code: "salt", amount: 6 }, { code: "sugars", amount: 50 }]);
  });

  test("a save without limits leaves them, and a limit on fat sits beside its target", async () => {
    const { save, get } = await on();
    await save({ targets: [{ code: "fat", amount: 70 }] });
    expect((await get()).limits).toEqual([...guideline]);
    expect((await get()).targets).toEqual([{ code: "fat", kind: "target", amount: 70 }]);
  });

  test("more than 100 % of energy is refused", async () => {
    const { save } = await on();
    expect((await refusal(() => save({ limits: [{ code: "fat", amount: 101 }] }))).code).toBe("invalid_input");
  });

  test("someone who had nutrition on before is filled in once", async () => {
    const storage = createMemoryStorage();
    const fixture = newFixture(storage);
    const stamp = "2026-01-01T00:00:00.000Z";
    await storage.transaction((tx) => tx.putPersonSettings(PersonSettingsRecord.parse({ person_id: fixture.home.person, tracking: true, tracking_since: "2026-01-01", energy_unit: null, on_target_percent: 10, close_percent: 20, created_at: stamp, updated_at: stamp })));
    await fixture.nutrition.fillGuidelines(fixture.home);
    await fixture.nutrition.fillGuidelines(fixture.home);
    expect((await fixture.nutrition.getTargets(fixture.home, { person_id: fixture.home.person })).limits).toEqual([...guideline]);
    expect(await fixture.nutrition.listEvents(fixture.home, {})).toHaveLength(1);
  });
});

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
