// F14: which food is in each place of a bowl: what the template was filled with, but for the places swapped by hand.
import type { FilledTemplateWire } from "@gramstock/recipes-contract/wire";
import type { FoodId } from "@gramstock/shared/ids";

export type BowlPartWire = FilledTemplateWire["parts"][number];
export type BowlChoiceWire = BowlPartWire["choices"][number];

/** By place: the food it was swapped for, or null for one left out. */
export type Swaps = ReadonlyMap<string, FoodId | null>;

export interface BowlPlace {
  /** Names the place in `Swaps`. */
  readonly key: string;
  /** What is in it; null when it is left out. */
  readonly choice: BowlChoiceWire | null;
  readonly swapped: boolean;
  /** What it may hold: not what another place of its part has. */
  readonly options: readonly BowlChoiceWire[];
  /** Whether leaving it out keeps the part's minimum. */
  readonly canLeaveOut: boolean;
}

export interface FilledBowlPart {
  readonly part: BowlPartWire;
  readonly places: readonly BowlPlace[];
}

const keyOf = (part: BowlPartWire, place: number): string => `${part.id}/${String(place)}`;

/**
 * The bowl to show, a place for each food up to the part's maximum. It is filled again when who eats or the plan
 * changes: a swap stays as long as its food may still be used, and the other places take what they were filled with.
 * A place is left out only while the part keeps its minimum.
 */
export function placesOf(filled: FilledTemplateWire, swaps: Swaps): FilledBowlPart[] {
  return filled.parts.map((part) => {
    const allowed = new Map(part.choices.map((choice) => [choice.food_id, choice]));
    const count = Math.min(part.max_count ?? part.choices.length, part.choices.length);
    const floor = Math.min(part.min_count, count);
    const swapped = new Map<number, FoodId>();
    const used = new Set<FoodId>();
    for (let place = 0; place < count; place += 1) {
      const swap = swaps.get(keyOf(part, place));
      if (swap !== undefined && swap !== null && allowed.has(swap) && !used.has(swap)) {
        swapped.set(place, swap);
        used.add(swap);
      }
    }
    const keptForLater = (place: number, food: FoodId): boolean => part.picks.some((pick, at) => at > place && pick === food && !swapped.has(at));
    const foods = Array.from({ length: count }, (_, place): FoodId | null => {
      const swap = swapped.get(place);
      if (swap !== undefined) {
        return swap;
      }
      const own = part.picks[place];
      if (own === undefined) {
        return null;
      }
      const food = used.has(own) ? part.picks.find((id) => !used.has(id) && !keptForLater(place, id)) : own;
      if (food === undefined) {
        return null;
      }
      used.add(food);
      return food;
    });
    let taken = foods.filter((food) => food !== null).length;
    // A swap can take the food another place needed for the minimum.
    for (let place = 0; place < count && taken < floor; place += 1) {
      const next = foods[place] === null ? part.choices.find((choice) => !used.has(choice.food_id))?.food_id : undefined;
      if (next !== undefined) {
        foods[place] = next;
        used.add(next);
        taken += 1;
      }
    }
    const leftOut = new Set<number>();
    for (let place = 0; place < count; place += 1) {
      const empty = foods[place] === null;
      if (swaps.get(keyOf(part, place)) === null && (empty || taken > floor)) {
        taken -= empty ? 0 : 1;
        foods[place] = null;
        leftOut.add(place);
      }
    }
    return {
      part,
      places: foods.map((food, place) => ({
        key: keyOf(part, place),
        choice: food === null ? null : (allowed.get(food) ?? null),
        swapped: swapped.has(place) || leftOut.has(place),
        options: part.choices.filter((choice) => choice.food_id === food || !foods.includes(choice.food_id)),
        canLeaveOut: taken - (food === null ? 0 : 1) >= floor,
      })),
    };
  });
}

/** The foods of each part, as the bowl is saved. */
export function partsToSend(bowl: readonly FilledBowlPart[]) {
  return bowl.map(({ part, places }) => ({ part_id: part.id, food_ids: places.flatMap((place) => (place.choice === null ? [] : [place.choice.food_id])) }));
}

/** What there isn't enough of for everyone, each food once. */
export function missingFrom(bowl: readonly FilledBowlPart[]): FoodId[] {
  return [...new Set(bowl.flatMap(({ places }) => places.flatMap((place) => place.choice?.missing ?? [])))];
}
