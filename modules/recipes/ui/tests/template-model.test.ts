// The template editor's state as pure functions: what each kind of part sends, and everything that stops a save (E12).
import { expect, test } from "bun:test";
import { TemplateView } from "@gramstock/recipes-contract/inputs";
import { FoodId, newId, RecipeTemplateId } from "@gramstock/shared/ids";
import {
  addChoice,
  addPart,
  allTicked,
  draftOfTemplate,
  emptyTemplate,
  movePart,
  newPart,
  readTemplate,
  removeChoice,
  removePart,
  setChoiceAmount,
  setPart,
  tickAll,
  toggleChoice,
  unitsOf,
  type Part,
  type TemplateDraft,
  type TemplateProblem,
} from "../src/template-model.ts";

const RICE = newId(FoodId);
const BASMATI = newId(FoodId);
const JASMINE = newId(FoodId);
const EGGS = newId(FoodId);
const SEEDS = newId(FoodId);
const NONE: ReadonlySet<FoodId> = new Set();

const category = (patch: Partial<Part> = {}): Part => ({ ...newPart("category"), categoryId: RICE, amount: "80", choices: [{ foodId: BASMATI, amount: "" }], ...patch });
const oneFood = (patch: Partial<Part> = {}): Part => ({ ...newPart("one_food"), amount: "60", choices: [{ foodId: EGGS, amount: "" }], ...patch });
const several = (patch: Partial<Part> = {}): Part => ({ ...newPart("several_foods"), name: "Garnish", choices: [{ foodId: SEEDS, amount: "5" }], ...patch });

const draft = (...parts: Part[]): TemplateDraft => ({ name: "Test Bowl", parts });
const codes = (of: TemplateDraft, archived = NONE): TemplateProblem["code"][] => {
  const read = readTemplate(of, archived);
  return read.ok ? [] : read.problems.map((problem) => problem.code);
};

test("each kind of part sends its own fields, in the order shown", () => {
  const parts = [category({ min: "0", instructions: "  Cook it. " }), oneFood(), several({ max: "3" })];
  const read: unknown = readTemplate({ name: "  Test Bowl ", parts }, NONE);
  expect(read).toEqual({
    ok: true,
    value: {
      name: "Test Bowl",
      parts: [
        { id: parts[0]?.id, kind: "category", category_id: RICE, min_count: 0, max_count: 1, amount_each: 80, instructions: "Cook it.", choices: [{ food_id: BASMATI }] },
        { id: parts[1]?.id, kind: "one_food", food_id: EGGS, amount_each: 60, min_count: 1, instructions: null },
        { id: parts[2]?.id, kind: "several_foods", name: "Garnish", min_count: 1, max_count: 3, instructions: null, choices: [{ food_id: SEEDS, amount_each: 5 }] },
      ],
    },
  });
});

test("a template needs a name and at least one part", () => {
  expect(codes(emptyTemplate())).toEqual(["name_required", "no_parts"]);
  expect(codes({ name: "x".repeat(201), parts: [oneFood()] })).toEqual(["name_too_long"]);
});

test("a new part says what is still to be filled in", () => {
  expect(codes(draft(newPart("category")))).toEqual(["category_required", "amount_invalid"]);
  expect(codes(draft(newPart("one_food")))).toEqual(["food_required", "amount_invalid"]);
  expect(codes(draft(newPart("several_foods")))).toEqual(["part_name_required", "too_few_choices"]);
});

test("a part allows at least as many foods as go in one bowl", () => {
  expect(readTemplate(draft(category({ min: "2", max: "2" })), NONE)).toMatchObject({ ok: false, problems: [{ code: "too_few_choices", count: 2, number: 1 }] });
  // The maximum may be more than the foods allowed.
  expect(codes(draft(category({ max: "5" })))).toEqual([]);
});

test("a minimum is 0 or more, a maximum 1 or more and no less", () => {
  for (const [min, max, code] of [["", "1", "min_invalid"], ["-1", "1", "min_invalid"], ["1.5", "2", "min_invalid"], ["0", "0", "max_invalid"], ["0", "201", "max_invalid"], ["2", "1", "min_above_max"]] as const) {
    expect({ min, max, codes: codes(draft(oneFood({ min, max }))) }).toEqual({ min, max, codes: [code] });
  }
});

test("amounts are whole numbers above 0, and each of several foods needs its own", () => {
  for (const amount of ["", "0", "1.5", "1,5", "-3", "ten", "1000000001"]) {
    expect({ amount, codes: codes(draft(oneFood({ amount }))) }).toEqual({ amount, codes: ["amount_invalid"] });
  }
  expect(readTemplate(draft(several({ choices: [{ foodId: SEEDS, amount: "" }] })), NONE)).toMatchObject({ ok: false, problems: [{ code: "choice_amount_invalid", foodId: SEEDS }] });
});

test("text past its limit and too many choices stop a save", () => {
  expect(codes(draft(several({ name: "x".repeat(101) })))).toEqual(["part_name_too_long"]);
  expect(codes(draft(oneFood({ instructions: "x".repeat(4001) })))).toEqual(["instructions_too_long"]);
  const many = Array.from({ length: 201 }, () => ({ foodId: newId(FoodId), amount: "" }));
  expect(codes(draft(category({ choices: many })))).toEqual(["too_many_choices"]);
});

test("a deleted food or category is named, and stops a save", () => {
  expect(codes(draft(category()), new Set([BASMATI]))).toEqual(["food_archived"]);
  expect(codes(draft(category()), new Set([RICE]))).toEqual(["category_archived"]);
});

test("ticking all ticks the category's foods and unticking all keeps what was added to them", () => {
  const part = category({ choices: [{ foodId: BASMATI, amount: "" }, { foodId: EGGS, amount: "" }] });
  const members = [BASMATI, JASMINE];
  const ticked = tickAll(draft(part), part.id, members);
  expect(ticked.parts[0]?.choices.map((choice) => choice.foodId)).toEqual([EGGS, BASMATI, JASMINE]);
  expect(allTicked(ticked.parts[0] ?? part, members)).toBe(true);
  expect(tickAll(ticked, part.id, members).parts[0]?.choices.map((choice) => choice.foodId)).toEqual([EGGS]);
  expect(allTicked(part, [])).toBe(false);
});

test("choices are allowed once, ticked and unticked, and a part of one food has one", () => {
  const bowl = draft(category(), oneFood());
  const [rice, egg] = bowl.parts;
  if (rice === undefined || egg === undefined) {
    throw new Error("two parts");
  }
  expect(addChoice(bowl, rice.id, BASMATI)).toEqual(bowl);
  expect(toggleChoice(bowl, rice.id, BASMATI).parts[0]?.choices).toEqual([]);
  expect(toggleChoice(bowl, rice.id, JASMINE).parts[0]?.choices).toHaveLength(2);
  expect(removeChoice(bowl, rice.id, BASMATI).parts[0]?.choices).toEqual([]);
  expect(addChoice(bowl, egg.id, SEEDS).parts[1]?.choices).toEqual([{ foodId: SEEDS, amount: "" }]);
  expect(setChoiceAmount(bowl, rice.id, BASMATI, "7").parts[0]?.choices[0]?.amount).toBe("7");
});

test("parts are added, changed, moved and removed", () => {
  const first = category();
  const second = oneFood();
  const both = addPart(draft(first), second);
  expect(movePart(both, second.id, 0).parts.map((part) => part.id)).toEqual([second.id, first.id]);
  expect(setPart(both, first.id, { min: "0" }).parts[0]?.min).toBe("0");
  expect(removePart(both, first.id).parts.map((part) => part.id)).toEqual([second.id]);
});

test("an amount's unit is that of what the part allows", () => {
  expect(unitsOf(["g", "g"])).toBe("g");
  expect(unitsOf(["ml"])).toBe("ml");
  expect(unitsOf(["g", "ml"])).toBe("mixed");
  expect(unitsOf([])).toBe("g");
});

test("a stored template opens as it was saved", () => {
  const made = { created_at: "2026-12-24T09:00:00.000Z", updated_at: "2026-12-24T09:00:00.000Z" };
  const id = newId(RecipeTemplateId);
  const part = several({ min: "0", max: "3", instructions: "Sprinkle." });
  const view = TemplateView.parse({
    template: { id, name: "Test Bowl", archived_at: null, ...made },
    parts: [
      {
        id: part.id, template_id: id, position: 0, kind: "several_foods", category_id: null, name: "Garnish", min_count: 0, max_count: 3, amount_each: null, instructions: "Sprinkle.", ...made,
        choices: [{ part_id: part.id, food_id: SEEDS, amount_each: 5, ...made }],
      },
    ],
    deleted_food_ids: [],
    last_cooked_at: null,
  });
  expect(draftOfTemplate(view)).toEqual(draft(part));
});
