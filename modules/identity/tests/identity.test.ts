// The household and its people: setting up once, who may change what, what is refused, and repeats.
import { expect, test } from "bun:test";
import { TimeZone } from "@gramstock/shared/dates";
import { newId, PersonId } from "@gramstock/shared/ids";
import { contextFor, newFixture, ORGANISER, refusal, SET_UP } from "./support.ts";

test("setting up makes the household and its first person once, and never overwrites them", async () => {
  const { identity, home } = await newFixture();
  const household = await identity.getHousehold(home);
  expect<string>(household.name).toBe("Test House");
  await identity.updateHousehold(home, { name: "Test Home", time_zone: "Asia/Tokyo", expected_updated_at: household.updated_at });
  await identity.setUp({ ...SET_UP, household: { ...SET_UP.household, name: "Test Other" }, person: { id: ORGANISER, display_name: "Test Again" } });
  expect<string>((await identity.getHousehold(home)).name).toBe("Test Home");
  const people = await identity.listPeople(home, {});
  expect(people.map((person) => [String(person.display_name), person.role, person.colour, person.user_id])).toEqual([["Test Organiser", "owner", "blue", null]]);
  expect(await identity.contextFacts(ORGANISER)).toEqual({ time_zone: TimeZone.parse("Asia/Tokyo"), role: "owner" });
  expect(await identity.contextFacts(newId(PersonId))).toBeNull();
});

test("a new person is a member without a login, with a colour nobody has until all are taken", async () => {
  const { identity, home, add } = await newFixture();
  const colours = [];
  for (const name of ["One", "Two", "Three", "Four", "Five", "Six", "Seven"]) {
    const person = await add(`Test ${name}`);
    expect([person.role, person.user_id]).toEqual(["member", null]);
    colours.push(person.colour);
  }
  expect(colours).toEqual(["green", "yellow", "orange", "pink", "violet", "blue", "green"]);

  // A removed person's colour is free again, before one that two people have.
  const green = (await identity.listPeople(home, {})).find((person) => person.colour === "yellow");
  await identity.archivePerson(home, { id: green?.id ?? "" });
  expect((await add("Test Eight")).colour).toBe("yellow");
});

test("the same request again changes nothing, and another with its ID is refused", async () => {
  const { identity, home, advance } = await newFixture();
  const input = { id: newId(PersonId), display_name: "Test Child" };
  const added = await identity.addPerson(home, input);
  advance(1000);
  expect(await identity.addPerson(home, input)).toEqual(added);
  expect(await refusal(() => identity.addPerson(home, { ...input, display_name: "Test Other" }))).toEqual({ code: "id_in_use", id: input.id });

  const save = { id: input.id, display_name: "Test Kid", colour: added.colour, expected_updated_at: added.updated_at };
  const saved = await identity.updatePerson(home, save);
  advance(1000);
  expect(await identity.updatePerson(home, save)).toEqual(saved);
  expect(await refusal(() => identity.updatePerson(home, { ...save, display_name: "Test Stale" }))).toEqual({ code: "changed_since_read", id: input.id, current_updated_at: saved.updated_at });

  const removed = await identity.archivePerson(home, { id: input.id });
  advance(1000);
  expect(await identity.archivePerson(home, { id: input.id })).toEqual(removed);

  const household = await identity.getHousehold(home);
  const rename = { name: "Test Home", time_zone: "Europe/London", expected_updated_at: household.updated_at };
  const renamed = await identity.updateHousehold(home, rename);
  expect(await identity.updateHousehold(home, rename)).toEqual(renamed);
  expect(await refusal(() => identity.updateHousehold(home, { ...rename, name: "Test Stale" }))).toEqual({ code: "changed_since_read", id: household.id, current_updated_at: renamed.updated_at });
});

test("names and time zones are checked", async () => {
  const { identity, home, add } = await newFixture();
  const child = await add("  Test Child  ");
  expect<string>(child.display_name).toBe("Test Child");
  expect(await refusal(() => add("   "))).toEqual({ code: "invalid_input", field: "display_name", reason: "too_small" });
  expect(await refusal(() => add("x".repeat(41)))).toEqual({ code: "invalid_input", field: "display_name", reason: "too_big" });
  expect(await refusal(() => add("TEST CHILD"))).toEqual({ code: "name_in_use", person_id: child.id });
  const household = await identity.getHousehold(home);
  const save = { name: "Test House", time_zone: "Europe/Nowhere", expected_updated_at: household.updated_at };
  expect(await refusal(() => identity.updateHousehold(home, save))).toEqual({ code: "invalid_input", field: "time_zone", reason: "invalid_time_zone" });
  expect(await refusal(() => identity.updateHousehold(home, { ...save, name: "", time_zone: "Europe/London" }))).toEqual({ code: "invalid_input", field: "name", reason: "too_small" });

  // Renaming onto someone is refused too, and a removed person's name is free.
  const other = await add("Test Other");
  expect(await refusal(() => identity.updatePerson(home, { id: other.id, display_name: "test child", colour: other.colour, expected_updated_at: other.updated_at }))).toEqual({ code: "name_in_use", person_id: child.id });
  await identity.archivePerson(home, { id: child.id });
  expect<string>((await add("Test Child")).display_name).toBe("Test Child");
});

test("only an organiser changes the household or anyone else, and a colour is its person's", async () => {
  const { identity, home, add } = await newFixture();
  const sam = await add("Test Sam");
  const member = contextFor(sam.id, "member");
  const household = await identity.getHousehold(member);
  const ownerOnly = { code: "owner_only" } as const;
  expect(await refusal(() => identity.updateHousehold(member, { name: "Test Mine", time_zone: "Europe/London", expected_updated_at: household.updated_at }))).toEqual(ownerOnly);
  expect(await refusal(() => identity.addPerson(member, { id: newId(PersonId), display_name: "Test Friend" }))).toEqual(ownerOnly);
  expect(await refusal(() => identity.archivePerson(member, { id: ORGANISER }))).toEqual(ownerOnly);
  expect(await refusal(() => identity.updatePerson(member, { id: sam.id, display_name: "Test Samuel", colour: sam.colour, expected_updated_at: sam.updated_at }))).toEqual(ownerOnly);
  expect((await identity.updatePerson(member, { id: sam.id, display_name: "Test Sam", colour: "violet", expected_updated_at: sam.updated_at })).colour).toBe("violet");

  const current = await identity.getPerson(home, { id: sam.id });
  expect(await refusal(() => identity.updatePerson(home, { id: sam.id, display_name: "Test Sam", colour: "pink", expected_updated_at: current.updated_at }))).toEqual({ code: "not_your_colour", person_id: sam.id });
});

test("reading and writing need their permissions", async () => {
  const { identity } = await newFixture();
  const nothing = contextFor(ORGANISER, "owner", []);
  expect(await refusal(() => identity.getHousehold(nothing))).toEqual({ code: "permission_denied", permission: "identity:read" });
  expect(await refusal(() => identity.listPeople(nothing, {}))).toEqual({ code: "permission_denied", permission: "identity:read" });
  expect(await refusal(() => identity.addPerson(contextFor(ORGANISER, "owner", ["identity:read"]), { id: newId(PersonId), display_name: "Test" }))).toEqual({ code: "permission_denied", permission: "identity:write" });
});

test("nobody removes themselves or the last organiser, and a removed person stays readable but unchangeable", async () => {
  const { identity, home, add } = await newFixture();
  expect(await refusal(() => identity.archivePerson(home, { id: ORGANISER }))).toEqual({ code: "cannot_remove_self" });
  // An organiser's context for someone who isn't in the household: the last organiser still can't go.
  expect(await refusal(() => identity.archivePerson(contextFor(newId(PersonId)), { id: ORGANISER }))).toEqual({ code: "last_owner", person_id: ORGANISER });

  const sam = await add("Test Sam");
  await identity.archivePerson(home, { id: sam.id });
  expect((await identity.listPeople(home, {})).map((person) => person.id)).toEqual([ORGANISER]);
  expect((await identity.listPeople(home, { include_removed: true })).map((person) => person.id)).toEqual([ORGANISER, sam.id]);
  expect((await identity.getPerson(home, { id: sam.id })).archived_at).not.toBeNull();
  expect(await identity.contextFacts(sam.id)).toBeNull();
  expect(await refusal(() => identity.updatePerson(home, { id: sam.id, display_name: "Test New", colour: sam.colour, expected_updated_at: sam.updated_at }))).toEqual({ code: "person_archived", person_id: sam.id });
  const unknown = newId(PersonId);
  expect(await refusal(() => identity.getPerson(home, { id: unknown }))).toEqual({ code: "person_not_found", person_id: unknown });
});

test("each person is told who they are", async () => {
  const { identity, home, add } = await newFixture();
  const sam = await add("Test Sam");
  expect((await identity.getMe(home)).id).toBe(ORGANISER);
  expect((await identity.getMe(contextFor(sam.id, "member"))).id).toBe(sam.id);
});
