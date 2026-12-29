// The HTTP API at the contract: the router called through a typed in-process client, outputs checked by their
// schemas. Paths and statuses over HTTP are tested in the host.
import { expect, test } from "bun:test";
import { createRouterClient, ORPCError } from "@orpc/server";
import type { CookWorkflows } from "@gramstock/recipes-contract/cook-workflows";
import { RecipesError } from "@gramstock/recipes-contract/errors";
import { createRecipesRouter, refuseInvalidInput } from "../src/router.ts";
import { draft, newFixture } from "./support.ts";

/** Cooking is the host's: its routes are tested there. */
const noWorkflows: CookWorkflows = { cook: () => Promise.reject(new Error("not here")), logMeal: () => Promise.reject(new Error("not here")), undo: () => Promise.reject(new Error("not here")) };

test("amounts are plain numbers in g or ml on the wire", async () => {
  const fixture = newFixture();
  const client = createRouterClient(createRecipesRouter(fixture.recipes, noWorkflows), { context: { request: fixture.home } });
  const input = { ...draft("Test Chili", [[fixture.catalog.product("Test Rice"), 100.5]]), finished_weight_g: 1500 };
  const made = await client.createRecipe(input);
  expect(made.ingredients.map((row) => row.amount)).toEqual([100.5]);
  expect(made.recipe.finished_weight_g).toBe(1500);
  expect(made.finished).toEqual({ weight_g: 1500, estimated: false });
  expect((await client.listRecipes()).map((row) => row.finished.weight_g)).toEqual([1500]);
  const scaled = await client.scaleRecipe({ id: input.id, target_g: 750 });
  expect([scaled.target_g, ...scaled.ingredients.map((row) => row.amount)]).toEqual([750, 50.25]);
  expect((await client.recipeOfFood({ food_id: input.output_food_id }))?.finished_weight_g).toBe(1500);
});

test("a refusal carries its status and the module's code", async () => {
  const fixture = newFixture();
  const client = createRouterClient(createRecipesRouter(fixture.recipes, noWorkflows), { context: { request: fixture.home }, interceptors: [refuseInvalidInput] });
  const refused = async (work: () => Promise<unknown>) => {
    try {
      await work();
    } catch (error) {
      if (error instanceof ORPCError && error.defined) {
        return { status: error.status, error: RecipesError.parse(error.data) };
      }
      throw error;
    }
    return expect.unreachable("not refused");
  };
  expect(await refused(() => client.createRecipe({ ...draft("Test Chili"), steps: [] }))).toEqual({ status: 422, error: { code: "no_steps" } });
  expect(await refused(() => client.createRecipe(draft("")))).toEqual({ status: 400, error: { code: "invalid_input", field: "name", reason: "too_small" } });
});
