// The template editor's state as pure functions (E12): what can be ticked, what adding and searching do, and everything that
// stops a save.
import { expect, test } from "bun:test";
import { TemplateView } from "@gramstock/recipes-contract/inputs";
import { FoodId, newId, RecipeTemplateId } from "@gramstock/shared/ids";
import {
  addPart,
  addRow,
  allowedIn,
  draftOfTemplate,
  movePart,
  newPart,
  newTemplate,
  pantryOf,
  readTemplate,
  removePart,
  removeRow,
  search,
  setPart,
  setRowAmount,
  setTicks,
  treeOf,
  unitsOf,
  type PantryFood,
  type Part,
  type TemplateDraft,
  type TemplateProblem,
} from "../src/template-model.ts";

const food = (name: string, kind: PantryFood["kind"] = "category", patch: Partial<PantryFood> = {}): PantryFood => ({ id: newId(FoodId), kind, name, label: name, measure: "g", archived: false, ...patch });
const VEGETABLES = food("Vegetables");
const BEANS = food("Beans");
const EDAMAME = food("Edamame");
const GREEN = food("Green beans");
const CARROT = food("Carrot");
const RICE = food("Rice");
const SUSHI = food("Sushi rice", "product");
const BASMATI = food("Basmati rice", "product");
const EGGS = food("Eggs", "product");
const SAUCE = food("Sauce", "recipe", { measure: "ml" });
const GONE = food("Old seeds", "product", { archived: true });
const FOODS = [VEGETABLES, BEANS, EDAMAME, GREEN, CARROT, RICE, SUSHI, BASMATI, EGGS, SAUCE, GONE];
const inside = (category: PantryFood, ...members: PantryFood[]) => members.map((member) => ({ category_id: category.id, member_id: member.id }));
const PANTRY = pantryOf(FOODS, [...inside(VEGETABLES, BEANS, CARROT), ...inside(BEANS, EDAMAME, GREEN), ...inside(RICE, SUSHI, BASMATI)], "en-US");

/** A group with these added to it, each 80 g. */
function group(...foods: PantryFood[]): Part {
  let draft: TemplateDraft = { name: "Test Bowl", type: "main", parts: [newPart()] };
  const id = draft.parts[0]?.id ?? newPart().id;
  for (const added of foods) {
    draft = setRowAmount(addRow(draft, id, PANTRY, added.id), id, added.id, "80");
  }
  return draft.parts[0] ?? newPart();
}
const draft = (...parts: Part[]): TemplateDraft => ({ name: "Test Bowl", type: "main", parts });
const codes = (of: TemplateDraft): TemplateProblem["code"][] => readTemplate(of, PANTRY).problems.map((problem) => problem.code);
const changed = (part: Part, patch: Partial<Part>): Part => ({ ...part, ...patch });

test("a category that holds categories can be ticked, one level under each, and any other is one row", () => {
  expect(treeOf(PANTRY, VEGETABLES.id)).toEqual({ headings: [{ id: BEANS.id, members: [EDAMAME.id, GREEN.id] }], loose: [CARROT.id], all: [EDAMAME.id, GREEN.id, CARROT.id] });
  expect(treeOf(PANTRY, RICE.id)).toBeNull();
  expect(treeOf(PANTRY, EGGS.id)).toBeNull();
});

test("the first thing added names the group, and a new row starts with the amount above it and everything ticked", () => {
  const empty = newPart();
  const one = addRow(draft(empty), empty.id, PANTRY, VEGETABLES.id);
  expect(one.parts[0]).toMatchObject({ name: "Vegetables", fresh: false, rows: [{ foodId: VEGETABLES.id, amount: "", ticked: [EDAMAME.id, GREEN.id, CARROT.id] }] });
  const two = addRow(setRowAmount(one, empty.id, VEGETABLES.id, "80"), empty.id, PANTRY, RICE.id);
  expect(two.parts[0]).toMatchObject({ name: "Vegetables", rows: [{}, { foodId: RICE.id, amount: "80", ticked: [] }] });
  // A name already typed stays.
  expect(addRow(setPart(draft(empty), empty.id, { name: "Greens" }), empty.id, PANTRY, RICE.id).parts[0]?.name).toBe("Greens");
  // Once each.
  expect(addRow(two, empty.id, PANTRY, RICE.id)).toEqual(two);
});

test("a group sends its rows with their ticks, in the order shown", () => {
  const part = changed(group(VEGETABLES, RICE, SAUCE), { name: " Test Group ", min: "0", max: "3", instructions: "  Cook it. " });
  const read: unknown = readTemplate({ name: "  Test Bowl ", type: "main", parts: [part] }, PANTRY);
  expect(read).toEqual({
    problems: [],
    waiting: false,
    value: {
      name: "Test Bowl",
      type: "main",
      parts: [
        {
          id: part.id,
          name: "Test Group",
          min_count: 0,
          max_count: 3,
          instructions: "Cook it.",
          rows: [
            { food_id: VEGETABLES.id, amount_each: 80, ticked: [EDAMAME.id, GREEN.id, CARROT.id] },
            { food_id: RICE.id, amount_each: 80, ticked: [] },
            { food_id: SAUCE.id, amount_each: 80, ticked: [] },
          ],
        },
      ],
    },
  });
  expect(allowedIn(PANTRY, part)).toEqual([EDAMAME.id, GREEN.id, CARROT.id, RICE.id, SAUCE.id]);
});

test("a new, untouched group is not called wrong, but nothing can be saved yet", () => {
  expect(readTemplate(newTemplate(), PANTRY)).toEqual({ value: null, problems: [], waiting: true });
  expect(readTemplate(draft(group(RICE), newPart()), PANTRY)).toMatchObject({ value: null, problems: [], waiting: true });
});

test("a template needs a name and at least one group, and each group a row and a name", () => {
  expect(codes({ name: "", type: "main", parts: [] })).toEqual(["name_required", "no_parts"]);
  expect(codes({ name: "x".repeat(201), type: "main", parts: [group(RICE)] })).toEqual(["name_too_long"]);
  const emptied = group(RICE);
  expect(codes(removeRow(draft(emptied), emptied.id, RICE.id))).toEqual(["no_rows"]);
  expect(codes(draft(changed(group(RICE), { name: " " })))).toEqual(["part_name_required"]);
  expect(codes(draft(changed(group(RICE), { name: "x".repeat(101) })))).toEqual(["part_name_too_long"]);
});

test("each group says one thing to put right at a time", () => {
  const part = changed(group(RICE), { name: "", min: "", instructions: "x".repeat(4001) });
  expect(codes(draft(part, changed(group(EGGS), { rows: [{ foodId: EGGS.id, amount: "", ticked: [] }] })))).toEqual(["part_name_required", "amount_invalid"]);
});

test("amounts are whole numbers above 0, one for each row", () => {
  for (const amount of ["", "0", "1.5", "1,5", "-3", "ten", "1000000001"]) {
    const part = group(EGGS);
    expect({ amount, codes: codes(setRowAmount(draft(part), part.id, EGGS.id, amount)) }).toEqual({ amount, codes: ["amount_invalid"] });
  }
});

test("a minimum and a maximum can be left out: no minimum is 0, no maximum is no limit", () => {
  for (const [min, max, saved] of [["", null, [0, null]], ["1", "", [1, null]], [" ", "1", [0, 1]]] as const) {
    expect(readTemplate(draft(changed(group(RICE), { min, max })), PANTRY).value?.parts).toMatchObject([{ min_count: saved[0], max_count: saved[1] }]);
  }
});

test("a minimum is 0 or more and at most the foods allowed, a maximum 1 or more and no less", () => {
  for (const [min, max, code] of [["-1", "1", "min_invalid"], ["1.5", "2", "min_invalid"], ["0", "0", "max_invalid"], ["0", "201", "max_invalid"], ["2", "1", "min_above_max"], ["2", "2", "too_few_choices"]] as const) {
    expect({ min, max, codes: codes(draft(changed(group(RICE), { min, max }))) }).toEqual({ min, max, codes: [code] });
  }
  // The maximum may be more than the foods allowed.
  expect(codes(draft(changed(group(RICE), { max: "5" })))).toEqual([]);
});

test("a category with nothing ticked stops a save", () => {
  const part = group(VEGETABLES);
  const none = setTicks(draft(part), part.id, VEGETABLES.id, [EDAMAME.id, GREEN.id, CARROT.id], false);
  expect(readTemplate(none, PANTRY).problems).toMatchObject([{ code: "nothing_ticked", foodId: VEGETABLES.id }]);
  expect(codes(setTicks(none, part.id, VEGETABLES.id, [CARROT.id], true))).toEqual([]);
});

test("a food is allowed once in a group, also as a product inside a category", () => {
  const part = group(RICE);
  expect(readTemplate(draft(changed(part, { rows: [...part.rows, { foodId: SUSHI.id, amount: "80", ticked: [] }] })), PANTRY).problems).toMatchObject([{ code: "food_twice", foodId: SUSHI.id }]);
  // The same food in two groups is fine.
  expect(codes(draft(group(RICE), group(SUSHI)))).toEqual([]);
});

test("a deleted food and a tick moved out of its category are named", () => {
  const part = group(EGGS);
  expect(codes(draft(changed(part, { rows: [{ foodId: GONE.id, amount: "5", ticked: [] }] })))).toEqual(["food_archived"]);
  const moved = changed(group(VEGETABLES), { rows: [{ foodId: VEGETABLES.id, amount: "5", ticked: [CARROT.id, EGGS.id] }] });
  expect(readTemplate(draft(moved), PANTRY).problems).toMatchObject([{ code: "food_moved", foodId: EGGS.id, categoryId: VEGETABLES.id }]);
});

test("a search says what each result is, or why adding it would change nothing", () => {
  const part = changed(group(RICE, VEGETABLES), {});
  const unticked = setTicks(draft(part), part.id, VEGETABLES.id, [EDAMAME.id], false).parts[0] ?? part;
  const found = (of: Part, text: string) => search(PANTRY, of, text, "en-US").map((hit) => [hit.food.name, hit.action.kind]);
  expect(found(part, "rice")).toEqual([["Rice", "added"], ["Basmati rice", "in"], ["Sushi rice", "in"]]);
  expect(search(PANTRY, unticked, "edamame", "en-US")[0]?.action).toEqual({ kind: "tick", row: VEGETABLES.id, foods: [EDAMAME.id] });
  expect(search(PANTRY, unticked, "beans", "en-US")[0]?.action).toEqual({ kind: "tick", row: VEGETABLES.id, foods: [EDAMAME.id] });
  expect(found(part, "beans")[0]).toEqual(["Beans", "in"]);
  expect(search(PANTRY, newPart(), "veg", "en-US")).toMatchObject([{ action: { kind: "add", foods: 3 } }]);
  expect(found(newPart(), "old")).toEqual([]);
  expect(found(newPart(), "  ")).toEqual([]);
});

test("groups are added, moved and removed", () => {
  const first = group(RICE);
  const second = group(EGGS);
  const both = addPart(draft(first), second);
  expect(movePart(both, second.id, 0).parts.map((part) => part.id)).toEqual([second.id, first.id]);
  expect(removePart(both, first.id).parts.map((part) => part.id)).toEqual([second.id]);
});

test("an amount's unit is that of what is allowed", () => {
  expect(unitsOf(["g", "g"])).toBe("g");
  expect(unitsOf(["ml"])).toBe("ml");
  expect(unitsOf(["g", "ml"])).toBe("mixed");
  expect(unitsOf([])).toBe("g");
});

test("a stored template opens as it was saved, named and ticked where it wasn't", () => {
  const made = { created_at: "2026-12-24T09:00:00.000Z", updated_at: "2026-12-24T09:00:00.000Z" };
  const id = newId(RecipeTemplateId);
  const part = newPart();
  const view = TemplateView.parse({
    template: { id, name: "Test Bowl", type: "snack", archived_at: null, ...made },
    parts: [
      {
        id: part.id, template_id: id, position: 0, name: null, min_count: 0, max_count: 3, instructions: "Chop.", ...made,
        rows: [{ part_id: part.id, food_id: VEGETABLES.id, position: 0, amount_each: 5, ticked: [], ...made }],
      },
    ],
    deleted_food_ids: [],
    moved_foods: [],
    last_cooked_at: null,
  });
  expect(draftOfTemplate(view, PANTRY)).toEqual({
    name: "Test Bowl",
    type: "snack",
    parts: [{ id: part.id, name: "Vegetables", min: "0", max: "3", instructions: "Chop.", fresh: false, rows: [{ foodId: VEGETABLES.id, amount: "5", ticked: [EDAMAME.id, GREEN.id, CARROT.id] }] }],
  });
});
