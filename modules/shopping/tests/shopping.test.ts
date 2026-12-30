// The list's rules (G1, G4, G5, B9a).
import { expect, test } from "bun:test";
import { newId, PersonId, ShoppingEntryId } from "@gramstock/shared/ids";
import { contextFor, newFixture, refusal } from "./support.ts";

test("a food with an amount, a food without one and free text go on the list, oldest first (G4)", async () => {
  const fixture = newFixture();
  const { shopping, home } = fixture;
  const onions = fixture.food("Test Onions");
  const id = newId(ShoppingEntryId);
  const added = await shopping.addEntry(home, { id, food_id: onions, amount: 700 });
  expect(Number(added.amount)).toBe(700_000);
  expect(added.added_by).toBe(home.person);
  fixture.advance(1);
  await shopping.addEntry(home, { id: newId(ShoppingEntryId), food_id: fixture.food("Test Milk", { measure: "ml" }) });
  await fixture.add("  Test candles ");
  expect((await shopping.listEntries(home)).map((row) => String(row.free_text ?? row.amount))).toEqual(["700000", "null", "Test candles"]);
  // Repeating it adds nothing; another entry under its ID is refused.
  expect(await shopping.addEntry(home, { id, food_id: onions, amount: 700 })).toEqual(added);
  expect(await refusal(() => shopping.addEntry(home, { id, food_id: onions, amount: 800 }))).toEqual({ code: "id_in_use", entry_id: id });
});

test("an entry is a food or free text, and only a food has an amount", async () => {
  const fixture = newFixture();
  const { shopping, home } = fixture;
  const food_id = fixture.food("Test Rice");
  const id = () => newId(ShoppingEntryId);
  expect(await refusal(() => shopping.addEntry(home, { id: id() }))).toMatchObject({ code: "invalid_input", reason: "food_or_text" });
  expect(await refusal(() => shopping.addEntry(home, { id: id(), food_id, free_text: "Test" }))).toMatchObject({ code: "invalid_input", reason: "food_or_text" });
  expect(await refusal(() => shopping.addEntry(home, { id: id(), free_text: "Test", amount: 1 }))).toMatchObject({ code: "invalid_input", field: "amount" });
  expect(await refusal(() => shopping.addEntry(home, { id: id(), food_id, amount: 0 }))).toMatchObject({ code: "invalid_input", field: "amount" });
  expect(await refusal(() => shopping.addEntry(home, { id: id(), food_id, amount: 1.2345 }))).toMatchObject({ code: "invalid_amount" });
  expect(await shopping.listEntries(home)).toEqual([]);
});

test("a food that is never stocked stays off the list (B9a)", async () => {
  const fixture = newFixture();
  const food_id = fixture.food("Test Tap water", { notStocked: true });
  expect(await refusal(() => fixture.shopping.addEntry(fixture.home, { id: newId(ShoppingEntryId), food_id }))).toEqual({ code: "food_not_stocked", food_id });
});

test("a food deleted while on the list stays on it, and can be changed and ticked, but not added again", async () => {
  const fixture = newFixture();
  const { shopping, home } = fixture;
  const food_id = fixture.food("Test Peas");
  const id = newId(ShoppingEntryId);
  const added = await shopping.addEntry(home, { id, food_id, amount: 500 });
  fixture.deleteFood(food_id);
  expect(await shopping.addEntry(home, { id, food_id, amount: 500 })).toEqual(added);
  const changed = await shopping.updateEntry(home, { id, amount: 400, expected_updated_at: added.updated_at });
  expect(Number(changed.amount)).toBe(400_000);
  await shopping.tickEntry(home, { id });
  expect(await shopping.listEntries(home)).toHaveLength(1);
  expect(await refusal(() => shopping.addEntry(home, { id: newId(ShoppingEntryId), food_id }))).toEqual({ code: "food_archived", food_id });
});

test("two people ticking the same entry both succeed, and the first tick is kept (G1, G5)", async () => {
  const fixture = newFixture();
  const { shopping, home } = fixture;
  const { id } = await fixture.add("Test candles");
  const first = await shopping.tickEntry(home, { id });
  fixture.advance(1000);
  expect(await shopping.tickEntry(contextFor(newId(PersonId)), { id })).toEqual(first);
  expect(first.checked_by).toBe(home.person);
  const unticked = await shopping.untickEntry(home, { id });
  expect([unticked.checked_at, unticked.checked_by]).toEqual([null, null]);
  expect(await shopping.untickEntry(home, { id })).toEqual(unticked);
});

test("an edit of an entry changed since it was read is refused (rule 6.12)", async () => {
  const fixture = newFixture();
  const { shopping, home } = fixture;
  const added = await fixture.add("Test candles");
  const ticked = await shopping.tickEntry(home, { id: added.id });
  const save = () => shopping.updateEntry(home, { id: added.id, free_text: "Test matches", expected_updated_at: added.updated_at });
  expect(await refusal(save)).toEqual({ code: "changed_since_read", entry_id: added.id, current_updated_at: ticked.updated_at });
  expect(await refusal(() => shopping.updateEntry(home, { id: added.id, amount: 1, expected_updated_at: ticked.updated_at }))).toMatchObject({ code: "invalid_input", field: "amount" });
});

test("clearing takes off the ticked entries that were named, and nothing else", async () => {
  const fixture = newFixture();
  const { shopping, home } = fixture;
  const bought = await fixture.add("Test one");
  const open = await fixture.add("Test two");
  const later = await fixture.add("Test three");
  await shopping.tickEntry(home, { id: bought.id });
  await shopping.tickEntry(home, { id: later.id });
  await shopping.clearTicked(home, { ids: [bought.id, open.id] });
  await shopping.clearTicked(home, { ids: [bought.id, open.id] });
  expect((await shopping.listEntries(home)).map((row) => row.id)).toEqual([open.id, later.id]);
});

test("reading and writing need their permissions", async () => {
  const fixture = newFixture();
  const reader = contextFor(newId(PersonId), ["shopping:read"]);
  expect(await refusal(() => fixture.shopping.addEntry(reader, { id: newId(ShoppingEntryId), free_text: "Test" }))).toEqual({ code: "permission_denied", permission: "shopping:write" });
});
