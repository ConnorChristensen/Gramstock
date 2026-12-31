// A1, A2: signing in, sessions and one-time links. The password hasher is a stand-in; the host's tests use the real one.
import { expect, test } from "bun:test";
import { newId, InviteId, PersonId } from "@gramstock/shared/ids";
import { contextFor, newFixture, ORGANISER, refusal } from "./support.ts";

const DAY = 86_400_000;
const WRONG = { code: "wrong_credentials" } as const;
const GONE = { code: "link_invalid" } as const;
const PASSWORD = "test password";

type Fixture = Awaited<ReturnType<typeof newFixture>>;

/** The organiser with a login, through the command's link. */
async function withOrganiser() {
  const fixture = await newFixture();
  const link = await fixture.identity.serverLink(null);
  const { token } = await fixture.identity.acceptLink({ token: link.token, username: "Test Organiser", password: PASSWORD });
  return { ...fixture, session: token };
}

function invite(fixture: Fixture, for_person_id: PersonId | null = null, purpose: "join" | "new_password" = "join") {
  return fixture.identity.createInvite(fixture.home, { id: newId(InviteId), purpose, for_person_id });
}

async function join(fixture: Fixture, name: string) {
  const link = await invite(fixture);
  return (await fixture.identity.acceptLink({ token: link.token, username: name, password: PASSWORD })).token;
}

const signIn = (fixture: Fixture, username: string, password = PASSWORD) => fixture.identity.signIn({ username, password });

test("the command's link gives the organiser a login and keeps them the same person", async () => {
  const fixture = await newFixture();
  const link = await fixture.identity.serverLink(null);
  expect([link.purpose, link.name]).toEqual(["join", "Test Organiser"]);
  expect(await fixture.identity.readLink({ token: link.token })).toEqual({ purpose: "join", household_name: "Test House", invited_by_name: null, name: "Test Organiser" });
  const { token } = await fixture.identity.acceptLink({ token: link.token, username: "Test Alex", password: PASSWORD });
  expect(await fixture.identity.session(token)).toMatchObject({ person: ORGANISER, role: "owner", locale: "en-GB", renewed: false });
  const people = await fixture.identity.listPeople(fixture.home, {});
  expect(people.map((person) => [person.id, String(person.display_name), person.user_id === null])).toEqual([[ORGANISER, "Test Alex", false]]);
  // Asked again, the command gives a new password instead, by name or not.
  expect((await fixture.identity.serverLink("test alex")).purpose).toBe("new_password");
  expect(await refusal(() => fixture.identity.serverLink("Test Nobody"))).toEqual({ code: "invalid_input", field: "name", reason: "person_not_found" });
});

test("someone new joins as a member, and signs in with their name whatever its capitals", async () => {
  const fixture = await withOrganiser();
  const link = await invite(fixture);
  expect(await fixture.identity.readLink({ token: link.token })).toEqual({ purpose: "join", household_name: "Test House", invited_by_name: "Test Organiser", name: null });
  await fixture.identity.acceptLink({ token: link.token, username: "  Test Sam ", password: PASSWORD });
  const { token } = await signIn(fixture, "TEST SAM");
  expect(await fixture.identity.session(token)).toMatchObject({ role: "member" });
});

test("a link works once, for 7 days, until it is withdrawn or replaced", async () => {
  const fixture = await withOrganiser();
  const accept = (token: string, username: string) => fixture.identity.acceptLink({ token, username, password: PASSWORD });

  const used = await invite(fixture);
  await accept(used.token, "Test Sam");
  expect(await refusal(() => accept(used.token, "Test Other"))).toEqual(GONE);
  expect(await refusal(() => fixture.identity.readLink({ token: used.token }))).toEqual(GONE);

  const expired = await invite(fixture);
  fixture.advance(7 * DAY);
  expect(await refusal(() => accept(expired.token, "Test Late"))).toEqual(GONE);

  const withdrawn = await invite(fixture);
  await fixture.identity.withdrawInvite(fixture.home, { id: withdrawn.invite.id });
  await fixture.identity.withdrawInvite(fixture.home, { id: withdrawn.invite.id });
  expect(await refusal(() => accept(withdrawn.token, "Test Late"))).toEqual(GONE);
  expect(await refusal(() => accept("not a token", "Test Late"))).toEqual(GONE);

  const child = await fixture.add("Test Child");
  const first = await invite(fixture, child.id);
  const second = await invite(fixture, child.id);
  expect(await refusal(() => accept(first.token, "Test Child"))).toEqual(GONE);
  // The same link asked for again gets a new token, and the old one stops.
  const again = await fixture.identity.createInvite(fixture.home, { id: second.invite.id, purpose: "join", for_person_id: child.id });
  expect(await refusal(() => accept(second.token, "Test Child"))).toEqual(GONE);
  expect((await fixture.identity.listInvites(fixture.home)).map((row) => row.id)).toEqual([second.invite.id]);
  await accept(again.token, "Test Child");
  expect((await fixture.identity.getPerson(fixture.home, { id: child.id })).user_id).not.toBeNull();
  expect(await fixture.identity.listInvites(fixture.home)).toEqual([]);
});

test("two people accepting one link at the same moment make one account", async () => {
  const fixture = await withOrganiser();
  const link = await invite(fixture);
  const results = await Promise.allSettled(["Test One", "Test Two"].map((username) => fixture.identity.acceptLink({ token: link.token, username, password: PASSWORD })));
  expect(results.map((result) => result.status).sort()).toEqual(["fulfilled", "rejected"]);
  expect(await fixture.identity.listPeople(fixture.home, {})).toHaveLength(2);
});

test("a name already taken, or a short password, is refused and leaves the link working", async () => {
  const fixture = await withOrganiser();
  const link = await invite(fixture);
  const accept = (username: string, password = PASSWORD) => fixture.identity.acceptLink({ token: link.token, username, password });
  expect(await refusal(() => accept("test organiser"))).toEqual({ code: "name_in_use", person_id: ORGANISER });
  expect(await refusal(() => accept(""))).toEqual({ code: "invalid_input", field: "username", reason: "too_small" });
  expect(await refusal(() => accept("Test Sam", "1234567"))).toEqual({ code: "invalid_input", field: "password", reason: "too_small" });
  // Characters, not UTF-16 units: seven of these are fourteen units.
  expect(await refusal(() => accept("Test Sam", "🍎".repeat(7)))).toEqual({ code: "invalid_input", field: "password", reason: "too_small" });
  await accept("Test Sam", "12345678");
  await signIn(fixture, "Test Sam", "12345678");
});

test("a wrong name and a wrong password get the same answer, and after five each try waits longer", async () => {
  const fixture = await withOrganiser();
  for (const username of ["Test Organiser", "Test Nobody", ""]) {
    expect(await refusal(() => signIn(fixture, username, "not the password"))).toEqual(WRONG);
  }
  for (let tries = 0; tries < 11; tries += 1) {
    await refusal(() => signIn(fixture, "test organiser", "not the password"));
  }
  expect(fixture.waits).toEqual([1000, 2000, 4000, 8000, 16_000, 32_000, 60_000]);
  // The right one is held too, and then counts from nothing again.
  await signIn(fixture, "Test Organiser");
  await refusal(() => signIn(fixture, "Test Organiser", "not the password"));
  expect(fixture.waits).toHaveLength(8);
});

test("only so many tries for a name wait their turn", async () => {
  const fixture = await withOrganiser();
  const results = await Promise.all(Array.from({ length: 7 }, () => refusal(() => signIn(fixture, "Test Organiser", "not the password"))));
  expect(results.map((error) => error.code).sort()).toEqual<string[]>(["too_many_tries", "too_many_tries", ...Array.from({ length: 5 }, () => "wrong_credentials")]);
});

test("a session lasts 90 days from its last use, noted at most once a day, and ends on signing out", async () => {
  const fixture = await withOrganiser();
  fixture.advance(DAY - 1);
  expect((await fixture.identity.session(fixture.session))?.renewed).toBe(false);
  fixture.advance(1);
  expect((await fixture.identity.session(fixture.session, { touch: false }))?.renewed).toBe(false);
  expect((await fixture.identity.session(fixture.session))?.renewed).toBe(true);
  fixture.advance(89 * DAY);
  expect(await fixture.identity.session(fixture.session, { touch: false })).not.toBeNull();
  fixture.advance(DAY);
  expect(await fixture.identity.session(fixture.session)).toBeNull();
  expect(await fixture.identity.pruneSessions()).toBe(0);
  fixture.advance(1);
  expect(await fixture.identity.pruneSessions()).toBe(1);

  const { token } = await signIn(fixture, "Test Organiser");
  await fixture.identity.signOut(token);
  await fixture.identity.signOut(token);
  expect(await fixture.identity.session(token)).toBeNull();
});

test("removing a person ends their sessions, their links and the links they made", async () => {
  const fixture = await withOrganiser();
  const sam = await join(fixture, "Test Sam");
  const person = (await fixture.identity.session(sam))?.person ?? newId(PersonId);
  const theirs = await invite(fixture, person, "new_password");
  // As if Sam had been an organiser and made one.
  const made = await fixture.identity.createInvite(contextFor(person, "owner"), { id: newId(InviteId), purpose: "join" });
  await fixture.identity.archivePerson(fixture.home, { id: person });
  expect(await fixture.identity.session(sam)).toBeNull();
  expect(await refusal(() => signIn(fixture, "Test Sam"))).toEqual(WRONG);
  for (const link of [theirs, made]) {
    expect(await refusal(() => fixture.identity.readLink({ token: link.token }))).toEqual(GONE);
  }
  // The name is free for someone else.
  await join(fixture, "Test Sam");
});

test("changing the password needs the current one and signs out the other devices", async () => {
  const fixture = await withOrganiser();
  const { token: other } = await signIn(fixture, "Test Organiser");
  const reset = await invite(fixture, ORGANISER, "new_password");
  const change = (current_password: string, new_password: string) => fixture.identity.changePassword(fixture.session, { current_password, new_password });
  expect(await refusal(() => change("not the password", "new test password"))).toEqual(WRONG);
  expect(await refusal(() => change(PASSWORD, "short"))).toEqual({ code: "invalid_input", field: "new_password", reason: "too_small" });
  await change(PASSWORD, "new test password");
  expect(await fixture.identity.session(fixture.session)).not.toBeNull();
  expect(await fixture.identity.session(other)).toBeNull();
  expect(await refusal(() => signIn(fixture, "Test Organiser"))).toEqual(WRONG);
  expect(await refusal(() => fixture.identity.readLink({ token: reset.token }))).toEqual(GONE);
  await signIn(fixture, "Test Organiser", "new test password");
  await fixture.identity.signOut(fixture.session);
  expect(await refusal(() => change("new test password", "newer test password"))).toEqual({ code: "not_signed_in" });
});

test("a new password from a link ends every session and signs this device in", async () => {
  const fixture = await withOrganiser();
  const link = await invite(fixture, ORGANISER, "new_password");
  expect(await fixture.identity.readLink({ token: link.token })).toMatchObject({ purpose: "new_password", name: "Test Organiser" });
  const { token } = await fixture.identity.acceptLink({ token: link.token, password: "new test password" });
  expect(await fixture.identity.session(fixture.session)).toBeNull();
  expect(await fixture.identity.session(token)).not.toBeNull();
  await signIn(fixture, "Test Organiser", "new test password");
});

test("only an organiser makes, lists and withdraws links, and only ones that fit the person", async () => {
  const fixture = await withOrganiser();
  const child = await fixture.add("Test Child");
  const made = await invite(fixture);
  const member = contextFor(child.id, "member");
  const ownerOnly = { code: "owner_only" } as const;
  expect(await refusal(() => fixture.identity.listInvites(member))).toEqual(ownerOnly);
  expect(await refusal(() => fixture.identity.createInvite(member, { id: newId(InviteId), purpose: "join" }))).toEqual(ownerOnly);
  expect(await refusal(() => fixture.identity.withdrawInvite(member, { id: made.invite.id }))).toEqual(ownerOnly);
  expect(await refusal(() => invite(fixture, ORGANISER))).toEqual({ code: "has_login", person_id: ORGANISER });
  expect(await refusal(() => invite(fixture, child.id, "new_password"))).toEqual({ code: "no_login", person_id: child.id });
  expect(await refusal(() => invite(fixture, null, "new_password"))).toEqual({ code: "invalid_input", field: "for_person_id", reason: "invalid_type" });
  // What is listed says nothing that opens the link.
  expect(Object.keys((await fixture.identity.listInvites(fixture.home))[0] ?? {}).sort()).toEqual(["created_at", "expires_at", "for_person_id", "id", "invited_by", "purpose"]);
});

test("the host's jobs act as the organiser longest in the household, with or without a login", async () => {
  const fixture = await newFixture();
  expect(await fixture.identity.jobFacts()).toMatchObject({ person: ORGANISER, user: null, locale: "en-GB" });
});

test("no event holds a password, a token or a hash", async () => {
  const fixture = await withOrganiser();
  const link = await invite(fixture);
  const events = JSON.stringify(await fixture.identity.listEvents(fixture.home, { limit: 1000 }));
  for (const secret of [PASSWORD, link.token, fixture.session, "hashed:"]) {
    expect(events).not.toContain(secret);
  }
});
