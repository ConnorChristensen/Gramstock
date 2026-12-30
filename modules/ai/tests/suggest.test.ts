// K6: suggesting foods for pasted lines.
import { expect, test } from "bun:test";
import { contextFor, newFixture, refusal } from "./support.ts";

test("AI is off until turned on, and needs a provider", async () => {
  const off = newFixture();
  expect((await off.ai.getSettings(off.home)).enabled).toBe(false);
  expect(await refusal(() => off.ai.suggestFoods(off.home, { lines: ["test line"] }))).toEqual({ code: "ai_off" });
  expect(await refusal(() => off.ai.previewSuggestions(off.home, { lines: ["test line"] }))).toEqual({ code: "ai_off" });
  expect(off.sent).toEqual([]);

  const unset = newFixture({ provider: false });
  await unset.turnOn();
  expect((await unset.ai.getSettings(unset.home)).provider).toBeNull();
  expect(await refusal(() => unset.ai.suggestFoods(unset.home, { lines: ["test line"] }))).toEqual({ code: "ai_not_set_up" });
});

test("only the lines without a food and the category names are sent, with a context that can't write", async () => {
  const fixture = newFixture();
  await fixture.turnOn();
  const flour = fixture.food("test flour");
  fixture.category("Test Herbs");
  fixture.category("Test Spices");
  fixture.answers([{ line: 1, name: "", category: null }]);

  expect(await fixture.ai.previewSuggestions(fixture.home, { lines: ["test flour", "test mystery"] })).toEqual({ lines: ["test mystery"], categories: ["Test Herbs", "Test Spices"] });
  expect(fixture.sent).toEqual([]);
  expect(await fixture.ai.suggestFoods(fixture.home, { lines: ["test flour", "test mystery"] })).toEqual({ suggestions: [{ food_id: flour }, { food_id: null }] });
  expect(fixture.sent).toEqual([{ lines: ["test mystery"], categories: ["Test Herbs", "Test Spices"] }]);
  expect(fixture.seen.flatMap((context) => context.permissions).filter((permission) => permission.endsWith(":write"))).toEqual([]);
});

test("nothing is sent when every line has a food by name", async () => {
  const fixture = newFixture();
  await fixture.turnOn();
  fixture.food("test flour");
  await fixture.ai.suggestFoods(fixture.home, { lines: ["test flour"] });
  expect(fixture.sent).toEqual([]);
});

test("a food found by the returned name wins over the category, and the category is used otherwise", async () => {
  const fixture = newFixture();
  await fixture.turnOn();
  // A parent category: it is found by name but is not in the list.
  const seeds = fixture.food("test seeds");
  fixture.category("Test Black Seeds");
  const paste = fixture.category("Test Paste");
  fixture.answers([
    { line: 2, name: "test unknown", category: 2 },
    { line: 1, name: "test seeds", category: 1 },
    { line: 3, name: "test other", category: null },
  ]);
  expect(await fixture.ai.suggestFoods(fixture.home, { lines: ["2 tbsp toasted seeds", "curry paste", "something"] })).toEqual({
    suggestions: [{ food_id: seeds }, { food_id: paste }, { food_id: null }],
  });
  expect(fixture.logged).toEqual([{ outcome: "answered", milliseconds: 0, usage: { input_tokens: 10, output_tokens: 5 } }]);
});

const BAD: readonly (readonly [string, unknown])[] = [
  ["not a list", { matches: [] }],
  ["a line missing", [{ line: 1, name: "a", category: null }]],
  ["a line twice", [{ line: 1, name: "a", category: null }, { line: 1, name: "b", category: null }]],
  ["a line that wasn't asked", [{ line: 1, name: "a", category: null }, { line: 3, name: "b", category: null }]],
  ["a category not in the list", [{ line: 1, name: "a", category: 2 }, { line: 2, name: "b", category: null }]],
  ["category 0", [{ line: 1, name: "a", category: 0 }, { line: 2, name: "b", category: null }]],
  ["a name of two lines", [{ line: 1, name: "a\nb", category: null }, { line: 2, name: "b", category: null }]],
];

test.each(BAD)("an answer with %s is refused whole", async (_what, answer) => {
  const fixture = newFixture();
  await fixture.turnOn();
  fixture.category("Test Herbs");
  fixture.answers(answer);
  expect(await refusal(() => fixture.ai.suggestFoods(fixture.home, { lines: ["one", "two"] }))).toEqual({ code: "ai_answer_invalid" });
  expect(fixture.logged.map((call) => call.outcome)).toEqual(["ai_answer_invalid"]);
});

test.each([
  ["not_set_up", "ai_not_set_up"],
  ["unreachable", "ai_unreachable"],
  ["rate_limited", "ai_rate_limited"],
  ["declined", "ai_declined"],
  ["answer_invalid", "ai_answer_invalid"],
] as const)("a provider that is %s refuses with %s", async (failure, code) => {
  const fixture = newFixture();
  await fixture.turnOn();
  fixture.fails(failure);
  expect(await refusal(() => fixture.ai.suggestFoods(fixture.home, { lines: ["one"] }))).toEqual({ code });
});

test("bad input and missing rights are refused", async () => {
  const fixture = newFixture();
  expect(await refusal(() => fixture.ai.updateSettings(contextFor(undefined, "member"), { enabled: true, expected_updated_at: null }))).toEqual({ code: "owner_only" });
  await fixture.turnOn();
  expect(await refusal(() => fixture.ai.suggestFoods(fixture.home, { lines: [] }))).toMatchObject({ code: "invalid_input" });
  expect(await refusal(() => fixture.ai.suggestFoods(fixture.home, { lines: ["a\nb"] }))).toMatchObject({ code: "invalid_input" });
  expect(await refusal(() => fixture.ai.suggestFoods(contextFor([]), { lines: ["a"] }))).toEqual({ code: "permission_denied", permission: "ai:read" });
});
