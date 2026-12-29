// Where a planned meal's recipe is cooked, logged and converted, from the plan and from Home.
import type { MealWire } from "@gramstock/planner-contract/wire";

/** The batch to make and the meal it is for, as cook mode and Log a meal read them. */
function cookQuery(meal: MealWire): string {
  const make = meal.batch_g === null || meal.batch_g === 0 ? "" : `make=${String(meal.batch_g)}&`;
  return `${make}meal=${meal.id}&date=${meal.date}`;
}

export function cookModeHref(meal: MealWire, recipe: string): string {
  return `/recipes/${recipe}/cook?${cookQuery(meal)}`;
}

export function logHref(meal: MealWire, recipe: string): string {
  return `/log?recipe=${recipe}&${cookQuery(meal)}`;
}

/** E9a: a recipe that isn't converted is converted in its editor first, which returns to the meal. */
export function convertHref(meal: MealWire, recipe: string): string {
  return `/recipes/${recipe}/edit?meal=${meal.id}&date=${meal.date}`;
}
