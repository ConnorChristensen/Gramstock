// Rule 6.11: every write publishes one event; a repeated or refused request publishes none; old ones are deleted.
import { expect, test } from "bun:test";
import { draft, inputOf, newFixture, refusal } from "./support.ts";
import type { Fixture } from "./support.ts";

async function published(fixture: Fixture, work: () => Promise<unknown>): Promise<string[]> {
  const before = (await fixture.recipes.listEvents(fixture.home, { limit: 1000 })).length;
  await work();
  fixture.advance(1);
  return (await fixture.recipes.listEvents(fixture.home, { limit: 1000 })).slice(before).map((event) => `${event.type} ${event.subject}`);
}

test("creating, saving and deleting each publish one event, repeats none", async () => {
  const fixture = newFixture();
  const input = draft("Test Chili");
  const changed = [`recipes.recipe.changed ${input.id}`];
  const create = () => fixture.recipes.createRecipe(fixture.home, input);
  expect(await published(fixture, create)).toEqual(changed);
  expect(await published(fixture, create)).toEqual([]);

  const save = { ...inputOf(await fixture.recipes.getRecipe(fixture.home, { id: input.id })), name: "Test Chili 2" };
  const update = () => fixture.recipes.updateRecipe(fixture.home, save);
  expect(await published(fixture, update)).toEqual(changed);
  expect(await published(fixture, update)).toEqual([]);
  expect(await published(fixture, () => refusal(() => fixture.recipes.updateRecipe(fixture.home, { ...save, name: "Test Stale" })))).toEqual([]);

  const archive = () => fixture.recipes.archiveRecipe(fixture.home, { id: input.id });
  expect(await published(fixture, archive)).toEqual(changed);
  expect(await published(fixture, archive)).toEqual([]);
});

test("events older than 30 days are deleted", async () => {
  const fixture = newFixture();
  await fixture.recipes.createRecipe(fixture.home, draft("Test Old"));
  fixture.advance(31 * 86_400_000);
  await fixture.recipes.createRecipe(fixture.home, draft("Test New"));
  expect(await fixture.recipes.pruneEvents()).toBe(1);
  expect(await fixture.recipes.listEvents(fixture.home, {})).toHaveLength(1);
});
