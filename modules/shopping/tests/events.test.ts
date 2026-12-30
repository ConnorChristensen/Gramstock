// Rule 6.11: every write publishes one event; a repeated or refused request publishes none; old ones are deleted.
import { expect, test } from "bun:test";
import { newFixture } from "./support.ts";

type Fixture = ReturnType<typeof newFixture>;

async function published(fixture: Fixture, work: () => Promise<unknown>): Promise<string[]> {
  const before = (await fixture.shopping.listEvents(fixture.home, { limit: 1000 })).length;
  await work();
  fixture.advance(1);
  return (await fixture.shopping.listEvents(fixture.home, { limit: 1000 })).slice(before).map((event) => `${event.type} ${event.subject}`);
}

test("every change publishes one event, repeats none", async () => {
  const fixture = newFixture();
  const { shopping, home } = fixture;
  const added = await fixture.add("Test candles");
  const { id } = added;
  const changed = [`shopping.entry.changed ${id}`];
  const rename = () => shopping.updateEntry(home, { id, free_text: "Test matches", expected_updated_at: added.updated_at });
  expect(await published(fixture, rename)).toEqual(changed);
  expect(await published(fixture, rename)).toEqual([]);
  expect(await published(fixture, () => shopping.tickEntry(home, { id }))).toEqual(changed);
  expect(await published(fixture, () => shopping.tickEntry(home, { id }))).toEqual([]);
  expect(await published(fixture, () => shopping.untickEntry(home, { id }))).toEqual(changed);
  expect(await published(fixture, () => shopping.untickEntry(home, { id }))).toEqual([]);
  expect(await published(fixture, () => shopping.clearTicked(home, { ids: [id] }))).toEqual([]);
  expect(await published(fixture, () => shopping.removeEntry(home, { id }))).toEqual(changed);
  expect(await published(fixture, () => shopping.removeEntry(home, { id }))).toEqual([]);
});

test("events older than 30 days are deleted", async () => {
  const fixture = newFixture();
  await fixture.add("Test old");
  fixture.advance(31 * 86_400_000);
  await fixture.add("Test new");
  expect(await fixture.shopping.pruneEvents()).toBe(1);
  expect(await fixture.shopping.listEvents(fixture.home, {})).toHaveLength(1);
});
