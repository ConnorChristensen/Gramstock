// E2, E3, E7: the finished weight, whether it is estimated, and scaling.
import { expect, test } from "bun:test";
import { toNumber } from "@gramstock/shared/amounts/shared";
import { draft, make, newFixture, refusal } from "./support.ts";
import { newId, RecipeId } from "@gramstock/shared/ids";
import { isUsable } from "../src/usable.ts";

test("until weighed the finished weight is the ingredient sum, a millilitre counting as a gram, marked estimated", async () => {
  const fixture = newFixture();
  const rice = fixture.catalog.product("Test Rice");
  const water = fixture.catalog.product("Test Water", "ml");
  const view = await make(fixture, "Test Rice Dish", [[rice, 200.5], [water, 400]]);
  expect(view.finished).toMatchObject({ estimated: true });
  expect(view.finished.weight_g === null ? null : toNumber(view.finished.weight_g)).toBe(600.5);
});

test("a weighed weight is used as it is, a no-cooking recipe uses the sum, and nothing to add up is no weight", async () => {
  const fixture = newFixture();
  const rice = fixture.catalog.product("Test Rice");
  const weighed = await fixture.recipes.createRecipe(fixture.home, { ...draft("Test Weighed", [[rice, 200]]), finished_weight_g: 550 });
  expect({ ...weighed.finished, weight_g: Number(weighed.finished.weight_g) / 1000 }).toEqual({ weight_g: 550, estimated: false });
  const salad = await fixture.recipes.createRecipe(fixture.home, { ...draft("Test Salad", [[rice, 200]]), no_cooking: true });
  expect({ ...salad.finished, weight_g: Number(salad.finished.weight_g) / 1000 }).toEqual({ weight_g: 200, estimated: false });
  const empty = await make(fixture, "Test Empty");
  expect(empty.finished).toEqual({ weight_g: null, estimated: false });
  expect(await refusal(() => fixture.recipes.scaleRecipe(fixture.home, { id: empty.recipe.id, target_g: 500 }))).toEqual({ code: "no_finished_weight", recipe_id: empty.recipe.id });
});

test("scaling keeps 3 decimals, rounding to the nearest thousandth", async () => {
  const fixture = newFixture();
  const [a, b, c] = [fixture.catalog.product("Test A"), fixture.catalog.product("Test B"), fixture.catalog.product("Test C", "ml")];
  const view = await fixture.recipes.createRecipe(fixture.home, { ...draft("Test Chili", [[a, 500], [b, 1], [c, 0.002]]), finished_weight_g: 1500 });
  const scaled = await fixture.recipes.scaleRecipe(fixture.home, { id: view.recipe.id, target_g: 1000 });
  expect(scaled.ingredients.filter(isUsable).map((row) => toNumber(row.amount))).toEqual([333.333, 0.667, 0.001]);
  // The recipe itself is unchanged.
  expect((await fixture.recipes.getRecipe(fixture.home, { id: view.recipe.id })).ingredients).toEqual(view.ingredients);
});

test("a target that isn't above 0, or too large to hold, is refused", async () => {
  const fixture = newFixture();
  const view = await fixture.recipes.createRecipe(fixture.home, { ...draft("Test Chili", [[fixture.catalog.product("Test A"), 1000]]), finished_weight_g: 1 });
  const scale = (target_g: number) => refusal(() => fixture.recipes.scaleRecipe(fixture.home, { id: view.recipe.id, target_g }));
  expect(await scale(0)).toEqual({ code: "invalid_input", field: "target_g", reason: "too_small" });
  expect(await scale(1_000_000_000)).toEqual({ code: "invalid_amount", field: "target_g", reason: "amount_too_large" });
  const unknown = newId(RecipeId);
  expect(await refusal(() => fixture.recipes.scaleRecipe(fixture.home, { id: unknown, target_g: 1 }))).toEqual({ code: "recipe_not_found", recipe_id: unknown });
});
