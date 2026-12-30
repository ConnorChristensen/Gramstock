// E9a: putting suggested foods on waiting lines, and taking them off again.
import { expect, test } from "bun:test";
import { FoodId, newId } from "@gramstock/shared/ids";
import { emptyDraft, newLine, setLine, type Draft, type Line } from "../src/editor-model.ts";
import { applySuggestions, clearSuggestions, waitingForFood } from "../src/suggest-model.ts";

const measure = () => "g" as const;
const pasted = (original: string, extra: Partial<Line> = {}): Line => ({ ...newLine(), original, ...extra });
const draftWith = (...lines: Line[]): Draft => ({ ...emptyDraft(), steps: emptyDraft().steps.map((step) => ({ ...step, lines })) });
const linesOf = (draft: Draft) => draft.steps.flatMap((step) => step.lines);

test("only pasted lines without a food wait for one", () => {
  const waiting = pasted("test flour");
  const draft = draftWith(waiting, newLine(), pasted("test milk", { food: { kind: "existing", id: newId(FoodId) } }));
  expect(waitingForFood(draft)).toEqual([{ id: waiting.id, text: "test flour" }]);
});

test("a suggestion fills the amount the line states, and replaces nothing chosen or removed meanwhile", () => {
  const [mine, theirs, offered] = [newId(FoodId), newId(FoodId), newId(FoodId)];
  const free = pasted("test flour 160g", { stated: { amount: 160, measure: "g" } });
  const chosen = pasted("test milk", { food: { kind: "existing", id: mine } });
  const gone = pasted("test salt");
  const result = applySuggestions(draftWith(free, chosen), new Map([[free.id, offered], [chosen.id, theirs], [gone.id, theirs]]), measure, "en");
  expect(linesOf(result.draft).map((line) => [line.food?.id, line.amount])).toEqual([[offered, "160"], [mine, ""]]);
  expect([...result.offers]).toEqual([[free.id, { food: offered, filled: "160" }]]);
});

test("a food that can't be chosen here isn't put on a line", () => {
  const line = pasted("test sauce");
  const result = applySuggestions(draftWith(line), new Map([[line.id, newId(FoodId)]]), () => undefined, "en");
  expect(result.offers.size).toBe(0);
  expect(linesOf(result.draft)[0]?.food).toBeNull();
});

test("clearing empties only what hasn't been changed", () => {
  const stated = { amount: 160, measure: "g" } as const;
  const [kept, edited, replaced] = [pasted("a 160g", { stated }), pasted("b 160g", { stated }), pasted("c")];
  const [food, other] = [newId(FoodId), newId(FoodId)];
  const applied = applySuggestions(draftWith(kept, edited, replaced), new Map([[kept.id, food], [edited.id, food], [replaced.id, food]]), measure, "en");
  const changed = setLine(setLine(applied.draft, edited.id, { amount: "150" }), replaced.id, { food: { kind: "existing", id: other } });
  expect(linesOf(clearSuggestions(changed, applied.offers)).map((line) => [line.food?.id ?? null, line.amount])).toEqual([[null, ""], [null, "150"], [other, ""]]);
});
