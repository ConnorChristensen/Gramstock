// Rule 6.11: every write publishes one event; a repeated or refused request publishes none; old ones are deleted.
import { expect, test } from "bun:test";
import { newId, PersonId } from "@gramstock/shared/ids";
import { newFixture, refusal, SET_UP } from "./support.ts";

type Fixture = Awaited<ReturnType<typeof newFixture>>;

async function published(fixture: Fixture, work: () => Promise<unknown>): Promise<string[]> {
  const before = (await fixture.identity.listEvents(fixture.home, { limit: 1000 })).length;
  await work();
  fixture.advance(1);
  return (await fixture.identity.listEvents(fixture.home, { limit: 1000 })).slice(before).map((event) => `${event.type} ${event.subject}`);
}

test("setting up publishes the household and its person, once", async () => {
  const fixture = await newFixture();
  const types = (await fixture.identity.listEvents(fixture.home, {})).map((event) => event.type);
  expect(types).toEqual(["identity.household.created", "identity.person.created"]);
  expect(await published(fixture, () => fixture.identity.setUp(SET_UP))).toEqual([]);
});

test("every change publishes one event, repeats and refusals none", async () => {
  const fixture = await newFixture();
  const { identity, home } = fixture;
  const household = await identity.getHousehold(home);
  const rename = () => identity.updateHousehold(home, { name: "Test Home", time_zone: "Europe/London", expected_updated_at: household.updated_at });
  expect(await published(fixture, rename)).toEqual([`identity.household.changed ${household.id}`]);
  expect(await published(fixture, rename)).toEqual([]);

  const id = newId(PersonId);
  const add = () => identity.addPerson(home, { id, display_name: "Test Sam" });
  expect(await published(fixture, add)).toEqual([`identity.person.created ${id}`]);
  expect(await published(fixture, add)).toEqual([]);

  const sam = await identity.getPerson(home, { id });
  const save = () => identity.updatePerson(home, { id, display_name: "Test Samira", colour: sam.colour, expected_updated_at: sam.updated_at });
  expect(await published(fixture, save)).toEqual([`identity.person.changed ${id}`]);
  expect(await published(fixture, save)).toEqual([]);
  expect(await published(fixture, () => refusal(() => identity.addPerson(home, { id: newId(PersonId), display_name: "test samira" })))).toEqual([]);

  const remove = () => identity.archivePerson(home, { id });
  expect(await published(fixture, remove)).toEqual([`identity.person.archived ${id}`]);
  expect(await published(fixture, remove)).toEqual([]);
});

test("events older than 30 days are deleted", async () => {
  const fixture = await newFixture();
  fixture.advance(31 * 86_400_000);
  await fixture.identity.addPerson(fixture.home, { id: newId(PersonId), display_name: "Test New" });
  expect(await fixture.identity.pruneEvents()).toBe(2);
  expect(await fixture.identity.listEvents(fixture.home, {})).toHaveLength(1);
});
