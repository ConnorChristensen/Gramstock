// The HTTP API at the contract: the router called through a typed in-process client, outputs checked by their
// schemas. Paths and statuses over HTTP are tested in the host.
import { expect, test } from "bun:test";
import { createRouterClient, ORPCError } from "@orpc/server";
import { NutritionError } from "@gramstock/nutrition-contract/errors";
import { createNutritionRouter, refuseInvalidInput } from "../src/router.ts";
import { newFixture, turnOn } from "./support.ts";

test("values are saved and read as plain numbers, and a refusal carries its status and code", async () => {
  const fixture = newFixture();
  const client = createRouterClient(createNutritionRouter(fixture.nutrition), { context: { request: fixture.home }, interceptors: [refuseInvalidInput] });
  const food_id = fixture.world.food("Test oats");
  try {
    await client.getFoodValues({ food_id });
    expect.unreachable("not refused");
  } catch (error) {
    if (!(error instanceof ORPCError) || !error.defined) {
      throw error;
    }
    expect({ status: error.status, error: NutritionError.parse(error.data) }).toEqual({ status: 403, error: { code: "nutrition_off" } });
  }
  await turnOn(fixture);
  await client.setFoodValues({ food_id, values: [{ code: "protein", per_100: 13.25, source: "label" }], expected_updated_at: null });
  expect(await client.getFoodValues({ food_id })).toMatchObject({ values: [{ code: "protein", per_100: 13.25, source: "label" }] });
  expect(await client.listTracking()).toEqual({ person_ids: [fixture.home.person] });
});
