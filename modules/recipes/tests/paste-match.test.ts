// E9a: which food a pasted line means, by name only, and which step it goes in.
import { expect, test } from "bun:test";
import { FoodId, newId } from "@gramstock/shared/ids";
import { readLines } from "../src/paste/lines.ts";
import { foodFinder, placeInSteps } from "../src/paste/match.ts";
import type { Candidate } from "../src/paste/match.ts";
import { readSteps } from "../src/paste/steps.ts";

function food(name: string, kind: Candidate["kind"] = "product"): Candidate {
  return { id: newId(FoodId), kind, name };
}

/** The name of the food a line finds among these, or null. */
function found(text: string, foods: readonly Candidate[]): string | null {
  const [line] = readLines(text);
  if (line?.kind !== "ingredient") {
    return expect.unreachable("not an ingredient");
  }
  const match = foodFinder(foods)(line);
  return foods.find((candidate) => candidate.id === match?.id)?.name ?? null;
}

test("the food with exactly these words, a simple plural included", () => {
  const foods = [food("Brown sugar"), food("Sugar"), food("Banana"), food("Berry"), food("Ei"), food("Tomato")];
  expect(found("3/4 cup brown sugar", foods)).toBe("Brown sugar");
  expect(found("3 bananas", foods)).toBe("Banana");
  expect(found("2 berries", foods)).toBe("Berry");
  expect(found("2 eien", foods)).toBe("Ei");
  expect(found("2 tomatoes", foods)).toBe("Tomato");
  expect(found("250 g BRÒWN SUGAR", foods)).toBe("Brown sugar");
});

test("else the food left when only describing words are taken away", () => {
  const foods = [food("Butter"), food("Milk"), food("Parsley"), food("Fresh parsley")];
  expect(found("1/3 cup melted butter", foods)).toBe("Butter");
  expect(found("finely chopped fresh parsley", foods)).toBe("Fresh parsley");
  // "coconut" describes nothing.
  expect(found("400 ml coconut milk", foods)).toBeNull();
});

test("a line that is a food's whole name is that food, its number too", () => {
  expect(found("7 Up", [food("7 Up"), food("Up")])).toBe("7 Up");
});

test("a category wins from a product of its name, and two equal matches are none", () => {
  expect(found("butter", [food("Butter"), food("Butter", "category")])).toBe("Butter");
  expect(found("butter", [food("Butter"), food("Butter")])).toBeNull();
  expect(found("melted butter", [food("Butter", "category"), food("Butter", "category")])).toBeNull();
  expect(found("butter", [])).toBeNull();
});

test("an ingredient goes in the first step that names it, the longest name first", () => {
  const steps = ["Toast the bread.", "Stir in the peanut butter.", "Add butter and the flours."];
  expect(placeInSteps(steps, [["butter"], ["peanut butter"], ["plain flour"], ["salt"], ["bread"]])).toEqual([2, 1, 2, 0, 0]);
});

test("the food's name places a line too", () => {
  expect(placeInSteps(["Wait.", "Add the flour."], [["all-purpose", "Test flour"]])).toEqual([1]);
});

test("the ten lines of the sample recipe land where its design shows them", () => {
  const lines = readLines(
    "3 ripe bananas, mashed\n1/3 cup melted butter\n3/4 cup packed brown sugar\n1 large egg, beaten\n1 tsp vanilla extract\n1 tsp baking soda\n1 1/2 tsp ground cinnamon\n1/4 tsp ground nutmeg\n1 1/2 cups all-purpose flour\n4 oz walnuts, chopped (optional)",
  );
  const { steps } = readSteps(
    "Preheat the oven to 350°F and grease a 9x5-inch loaf pan.\n\nMash the bananas in a bowl and stir in the melted butter.\n\nMix in the sugar, egg and vanilla.\n\nStir in the baking soda, cinnamon and nutmeg, then fold in the flour and walnuts.\n\nPour into the pan and bake for 55 to 65 minutes, until a skewer comes out clean.",
  );
  const names = lines.flatMap((line) => (line.kind === "ingredient" ? [[line.name]] : []));
  expect(placeInSteps(steps, names).map((step) => step + 1)).toEqual([2, 2, 3, 3, 3, 4, 4, 4, 4, 4]);
});
