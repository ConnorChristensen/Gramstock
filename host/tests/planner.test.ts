// The planner over HTTP on the real modules: a recipe is planned, its week says what stock can't cover, and the
// registry and event feed know the module.
import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { FoodId, newId, PlanEntryId, RecipeId, RecipeIngredientId, RecipeStepId } from "@gramstock/shared/ids";
import { loadConfig } from "../src/config.ts";
import { DEV_PERSON } from "../src/dev-context.ts";
import { createHost } from "../src/main.ts";

const folder = mkdtempSync(join(tmpdir(), "gramstock-plan-"));
afterAll(() => {
  rmSync(folder, { recursive: true, force: true });
});

const Week = z.object({ today: z.string(), meals: z.array(z.object({ id: z.string(), batch_g: z.number().nullable(), label: z.object({ name: z.string() }), missing: z.array(z.object({ name: z.string() })).nullable() })) });
const Slots = z.object({ slots: z.array(z.object({ id: z.string(), name: z.string() })) });

test("a planned recipe is in its week, short of what stock doesn't have", async () => {
  const { app } = await createHost(loadConfig({ GRAMSTOCK_DEV_MODE: "1", DATABASE_URL: `file:${join(folder, "host.sqlite")}`, GRAMSTOCK_DEV_TIME_ZONE: "Europe/London", GRAMSTOCK_DEV_LOCALE: "nl" }));
  const send = async (method: string, path: string, body?: unknown) => {
    const response = await app.request(path, { method, headers: body === undefined ? {} : { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
    expect(response.status).toBe(200);
    const text = await response.text();
    const json: unknown = text === "" ? undefined : JSON.parse(text);
    return json;
  };
  const rice = newId(FoodId);
  await send("POST", "/catalog/foods", { kind: "product", id: rice, name: "Test Rice", measure: "g", loose: true });
  const recipe = newId(RecipeId);
  const step = newId(RecipeStepId);
  await send("POST", "/recipes", { id: recipe, output_food_id: newId(FoodId), name: "Test Rice Bowl", type: "main", steps: [{ id: step, text: "Cook" }], ingredients: [{ id: newId(RecipeIngredientId), step_id: step, food_id: rice, amount: 200 }] });

  const slots = Slots.parse(await send("GET", "/planner/slots")).slots;
  expect(slots.map((slot) => slot.name)).toEqual(["Ontbijt", "Lunch", "Avondeten", "Snacks"]);
  const { today } = Week.parse(await send("GET", "/planner/week"));
  const id = newId(PlanEntryId);
  await send("POST", "/planner/entries", { id, date: today, slot_id: slots[2]?.id, what: { kind: "cook", recipe_id: recipe }, portions: [{ person_id: DEV_PERSON, grams: 300, origin: "manual" }] });
  const week = Week.parse(await send("GET", `/planner/week?date=${today}`));
  expect(week.meals).toEqual([{ id, batch_g: 300, label: { name: "Test Rice Bowl" }, missing: [{ name: "Test Rice" }] }]);
  await send("DELETE", `/planner/entries/${id}`);
  expect(Week.parse(await send("GET", "/planner/week")).meals).toEqual([]);
});
