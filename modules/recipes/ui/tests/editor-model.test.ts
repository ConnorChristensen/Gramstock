// The editor's state as pure functions: moving steps and lines, and reading what was typed into what the API takes.
import { expect, test } from "bun:test";
import { FoodId, newId } from "@gramstock/shared/ids";
import {
  addLine,
  addStep,
  emptyDraft,
  lineNeighbour,
  moveLine,
  moveStep,
  newFood,
  newFoods,
  readDraft,
  removeStep,
  setLine,
  setNewMeasure,
  setStepText,
  type Draft,
} from "../src/editor-model.ts";

const FOOD = newId(FoodId);
const existing = { kind: "existing", id: FOOD } as const;

/** Two steps, the first with two lines and the second with one, all filled in. */
function filled(): Draft {
  let draft = addStep({ ...emptyDraft(), name: "Test Chili" });
  const [first, second] = draft.steps;
  if (first === undefined || second === undefined) {
    throw new Error("two steps expected");
  }
  // The second step was added with its line.
  draft = addLine(addLine(draft, first.id), first.id);
  draft = setStepText(setStepText(draft, first.id, "Fry"), second.id, "Simmer");
  for (const [index, line] of draft.steps.flatMap((step) => step.lines).entries()) {
    draft = setLine(draft, line.id, { food: existing, amount: String(index + 1) });
  }
  return draft;
}

const amounts = (draft: Draft) => draft.steps.map((step) => step.lines.map((line) => line.amount));
const lineAt = (draft: Draft, step: number, line: number) => {
  const found = draft.steps[step]?.lines[line];
  if (found === undefined) {
    throw new Error("no such line");
  }
  return found;
};
const stepAt = (draft: Draft, step: number) => {
  const found = draft.steps[step];
  if (found === undefined) {
    throw new Error("no such step");
  }
  return found;
};
const problemsOf = (draft: Draft, archived = new Set<FoodId>()) => {
  const read = readDraft(draft, archived);
  return read.ok ? [] : read.problems.map((problem) => problem.code);
};

test("a filled draft reads into what the API takes, with either decimal separator and trimmed text", () => {
  let draft = filled();
  draft = setLine({ ...draft, weight: "1500,5" }, lineAt(draft, 0, 0).id, { amount: " 2,5 ", note: "  finely chopped  ", optional: true });
  const read = readDraft(draft, new Set());
  expect(read.ok).toBe(true);
  if (read.ok) {
    expect(read.value.finished_weight_g).toBe(1500.5);
    expect(read.value.ingredients.map((row) => row.amount)).toEqual([2.5, 2, 3]);
    expect(read.value.ingredients[0]).toMatchObject({ note: "finely chopped", optional: true });
    expect<string | null | undefined>(read.value.ingredients[1]?.note).toBeNull();
  }
});

test("an empty draft names everything that is missing", () => {
  expect(problemsOf(emptyDraft())).toEqual(["name_required", "text_required"]);
  expect(problemsOf({ ...emptyDraft(), name: "Test", steps: [] })).toEqual(["no_steps"]);
});

test("a line with anything on it needs a food that still exists and an amount above zero", () => {
  let draft = filled();
  draft = setLine(draft, lineAt(draft, 0, 0).id, { food: null, amount: "", optional: true });
  draft = setLine(draft, lineAt(draft, 0, 1).id, { amount: "0" });
  draft = setLine(draft, lineAt(draft, 1, 0).id, { amount: "1.2345" });
  expect(problemsOf(draft)).toEqual(["food_required", "amount_required", "amount_invalid", "amount_invalid"]);
  expect(problemsOf(filled(), new Set([FOOD]))).toEqual(["food_archived", "food_archived", "food_archived"]);
});

test("a line nothing was entered on is no ingredient; anything entered on it makes it one", () => {
  const draft = addStep(filled());
  const blank = lineAt(draft, 2, 0).id;
  const read = readDraft(setStepText(draft, stepAt(draft, 2).id, "Rest"), new Set());
  expect(read.ok && read.value.ingredients).toHaveLength(3);
  for (const patch of [{ note: "to taste" }, { optional: true }]) {
    expect(problemsOf(setLine(setStepText(draft, stepAt(draft, 2).id, "Rest"), blank, patch))).toEqual(["food_required", "amount_required"]);
  }
});

test("a no cooking recipe sends no finished weight, whatever was typed before", () => {
  const read = readDraft({ ...filled(), noCooking: true, weight: "abc" }, new Set());
  expect(read.ok && read.value.finished_weight_g).toBeNull();
  expect(problemsOf({ ...filled(), weight: "0" })).toEqual(["weight_invalid"]);
});

test("a line moves within its step and then into the next, and stops at the ends", () => {
  let draft = filled();
  const first = lineAt(draft, 0, 0).id;
  expect(lineNeighbour(draft, first, -1)).toBeNull();
  for (const expected of [[["2", "1"], ["3"]], [["2"], ["1", "3"]], [["2"], ["3", "1"]]]) {
    const to = lineNeighbour(draft, first, 1);
    expect(to).not.toBeNull();
    if (to !== null) {
      draft = moveLine(draft, first, to.stepId, to.index);
    }
    expect(amounts(draft)).toEqual(expected);
  }
  expect(lineNeighbour(draft, first, 1)).toBeNull();
  // Up from the top of a step goes to the end of the step before.
  const third = lineAt(draft, 1, 0).id;
  const up = lineNeighbour(draft, third, -1);
  expect(up).toEqual({ stepId: stepAt(draft, 0).id, index: 1 });
});

test("steps move with their lines, and a removed step takes its lines", () => {
  const draft = filled();
  const second = stepAt(draft, 1).id;
  expect(amounts(moveStep(draft, second, 0))).toEqual([["3"], ["1", "2"]]);
  expect(amounts(moveStep(draft, second, 9))).toEqual([["1", "2"], ["3"]]);
  expect(amounts(removeStep(draft, second))).toEqual([["1", "2"]]);
});

test("a new category is made once however many lines use it, and they share its measure", () => {
  let draft = filled();
  const food = newFood("  Test Beans ");
  draft = setLine(setLine(draft, lineAt(draft, 0, 0).id, { food }), lineAt(draft, 1, 0).id, { food });
  expect(newFoods(draft)).toHaveLength(1);
  draft = setNewMeasure(draft, food.id, "ml");
  expect(newFoods(draft)[0]).toMatchObject({ name: "Test Beans", measure: "ml" });
  expect([lineAt(draft, 0, 0), lineAt(draft, 1, 0)].map((line) => line.food?.kind === "new" && line.food.measure)).toEqual(["ml", "ml"]);
});
