// What each person's portion of a meal being added or changed would be (F3): their day with this meal in it, sized as
// it would be once saved. Nothing is written.
import type { AutoPortionsInput, DayPortions, Served } from "@gramstock/nutrition-contract/inputs";
import type { PreviewPortionsInput } from "@gramstock/planner-contract/inputs";
import type { TargetNutrient } from "@gramstock/nutrition-contract/nutrients";
import type { LocalDate } from "@gramstock/shared/dates";
import type { FoodId, MealSlotId, PersonId } from "@gramstock/shared/ids";
import type { z } from "zod";
import { dayOf, mealsOf } from "./automatic.ts";
import type { Plan } from "./plan.ts";

type Input = z.output<typeof PreviewPortionsInput>;

export interface Previewed {
  /** The plan of the meal's day. */
  readonly plan: Plan;
  readonly input: Input;
  /** What the meal serves. */
  readonly served: Served;
  /** Whether its portions can be automatic. */
  readonly sizable: boolean;
  readonly today: LocalDate;
  readonly removed: ReadonlySet<PersonId>;
}

/** Each person's day with the meal as it would be, for nutrition to size. Saving it would end their skip of its slot. */
export function previewDays({ plan, input, served, sizable, today, removed }: Previewed): AutoPortionsInput["days"] {
  return input.portions.map((row) =>
    dayOf(
      plan,
      input.date,
      row.person_id,
      [
        ...mealsOf(plan, input.date, row.person_id, today, removed).filter((meal) => meal.entry_id !== input.entry_id),
        { entry_id: input.entry_id, slot_id: input.slot_id, served, grams: row.grams ?? 0, fixed: !sizable || row.origin !== "auto" },
      ],
      input.slot_id,
    ),
  );
}

/** The first meal of a day that lacks a value, in the order they are eaten, what it lacks and a food that does. */
export function firstLacking({ plan, input }: Previewed, day: Extract<DayPortions, { status: "unknown_value" }>): { slot_id: MealSlotId; codes: readonly TargetNutrient[]; food_id: FoodId } | null {
  const meals = day.lacking.map((lacking) => {
    const entry = plan.entries.get(lacking.entry_id);
    // The meal being added isn't on the plan yet: it goes last in its slot.
    const slot_id = entry?.slot_id ?? input.slot_id;
    return { slot_id, row: plan.slots.get(slot_id)?.position ?? 0, position: entry?.position ?? Number.MAX_SAFE_INTEGER, lacking };
  });
  const [first] = meals.toSorted((a, b) => a.row - b.row || a.position - b.position);
  const [food_id] = first?.lacking.missing ?? [];
  return first === undefined || food_id === undefined ? null : { slot_id: first.slot_id, codes: first.lacking.codes, food_id };
}
