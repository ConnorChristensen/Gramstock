// How the planner's answers cross the HTTP API: the module holds an amount as whole thousandths, the API carries
// it as a JSON number in g or ml with at most 3 decimals (ERD section 9). The `…ToWire` functions are the only
// place thousandths become numbers.
import { z } from "zod";
import { toNumber, WireAmount } from "@gramstock/shared/amounts/shared";
import { BatchOption, Meal, MealLabel, UsualPortion, WeekView } from "./inputs.ts";

export const MealLabelWire = MealLabel.extend({ package_size: WireAmount.nullable() });
export type MealLabelWire = z.infer<typeof MealLabelWire>;

export const MealWire = Meal.extend({
  label: MealLabelWire,
  extra_g: WireAmount.nullable(),
  batch_g: WireAmount.nullable(),
  later_g: WireAmount.nullable(),
  portions: z.array(Meal.shape.portions.element.extend({ grams: WireAmount })),
});
export type MealWire = z.infer<typeof MealWire>;

export const WeekViewWire = WeekView.extend({ meals: z.array(MealWire) });
export type WeekViewWire = z.infer<typeof WeekViewWire>;

export const BatchOptionWire = BatchOption.extend({ label: MealLabelWire, left_g: WireAmount });
export type BatchOptionWire = z.infer<typeof BatchOptionWire>;

export const UsualPortionWire = UsualPortion.extend({ grams: WireAmount.nullable() });
export type UsualPortionWire = z.infer<typeof UsualPortionWire>;

export function usualPortionToWire(portion: UsualPortion): UsualPortionWire {
  return { ...portion, grams: portion.grams === null ? null : toNumber(portion.grams) };
}

function labelToWire(label: MealLabel): MealLabelWire {
  return { ...label, package_size: label.package_size === null ? null : toNumber(label.package_size) };
}

export function weekToWire(week: WeekView): WeekViewWire {
  return {
    ...week,
    meals: week.meals.map((meal) => ({
      ...meal,
      label: labelToWire(meal.label),
      extra_g: meal.extra_g === null ? null : toNumber(meal.extra_g),
      batch_g: meal.batch_g === null ? null : toNumber(meal.batch_g),
      later_g: meal.later_g === null ? null : toNumber(meal.later_g),
      portions: meal.portions.map((portion) => ({ ...portion, grams: toNumber(portion.grams) })),
    })),
  };
}

export function batchToWire(batch: BatchOption): BatchOptionWire {
  return { ...batch, label: labelToWire(batch.label), left_g: toNumber(batch.left_g) };
}
