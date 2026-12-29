// The HTTP API at the contract: the router called through a typed in-process client, outputs checked by their
// schemas. Paths and statuses over HTTP are tested in the host.
import { expect, test } from "bun:test";
import { createRouterClient, ORPCError } from "@orpc/server";
import { PlannerError } from "@gramstock/planner-contract/errors";
import type { MealWorkflows } from "@gramstock/planner-contract/meal-workflows";
import { newId, PlanEntryId } from "@gramstock/shared/ids";
import { createPlannerRouter, refuseInvalidInput } from "../src/router.ts";
import { day, newFixture, portion } from "./support.ts";

/** Eating, bowls, removing and correcting are the host's: these routes aren't called here. */
const noWorkflows: MealWorkflows = {
  addBowl: () => expect.unreachable("not called"),
  removeMeal: () => expect.unreachable("not called"),
  planEat: () => expect.unreachable("not called"),
  eat: () => expect.unreachable("not called"),
  checkUndoEat: () => expect.unreachable("not called"),
  undoEat: () => expect.unreachable("not called"),
  addPastMeal: () => expect.unreachable("not called"),
  correctMeal: () => expect.unreachable("not called"),
  removePastMeal: () => expect.unreachable("not called"),
  skipMeal: () => expect.unreachable("not called"),
  undoSkip: () => expect.unreachable("not called"),
};

test("a meal is added and read in its week with amounts as plain numbers, and a refusal carries its status and code", async () => {
  const fixture = await newFixture();
  const client = createRouterClient(createPlannerRouter(fixture.planner, noWorkflows), { context: { request: fixture.home }, interceptors: [refuseInvalidInput] });
  const person = fixture.world.person("Test One");
  const id = newId(PlanEntryId);
  const slot_id = fixture.slots[0] ?? expect.unreachable("slot");
  await client.addEntry({ id, date: day("2026-03-05"), slot_id, what: { kind: "cook", recipe_id: fixture.world.recipe("Test Stew"), extra_g: 0.5 }, portions: [portion(person, 100.25)] });
  const found = await client.getWeek({});
  expect(found.meals).toMatchObject([{ id, batch_g: 100.75, extra_g: 0.5, portions: [{ grams: 100.25 }] }]);

  try {
    await client.addEntry({ id: newId(PlanEntryId), date: day("2026-03-01"), slot_id, what: { kind: "food", food_id: fixture.world.food("Test Bar") }, portions: [portion(person, 1)] });
    expect.unreachable("not refused");
  } catch (error) {
    if (!(error instanceof ORPCError) || !error.defined) {
      throw error;
    }
    expect({ status: error.status, error: PlannerError.parse(error.data) }).toEqual({ status: 422, error: { code: "day_past" } });
  }
});
