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
}

export interface FilledBowlPart {
  readonly part: BowlPartWire;
  readonly places: readonly BowlPlace[];
}

const keyOf = (part: BowlPartWire, place: number): string => `${part.id}/${String(place)}`;

/**
 * The bowl to show. It is filled again when who eats or the plan changes: a swap stays as long as its food may
 * still be used, and the other places take what they were filled with, or the next best where a swap took that.
 */
export function placesOf(filled: FilledTemplateWire, swaps: Swaps): FilledBowlPart[] {
  return filled.parts.map((part) => {
    const allowed = new Map(part.choices.map((choice) => [choice.food_id, choice]));
    const count = Math.min(part.pick_count, part.choices.length);
    const settled = new Map<number, FoodId | null>();
    const used = new Set<FoodId>();
    for (let place = 0; place < count; place += 1) {
      const swap = swaps.get(keyOf(part, place));
      if (swap === null ? part.optional : swap !== undefined && allowed.has(swap) && !used.has(swap)) {
        settled.set(place, swap ?? null);
        if (swap) {
          used.add(swap);
        }
      }
    }
    // An optional part is never given a food that nothing chose for it.
    const next = [...part.picks, ...(part.optional ? [] : part.choices.map((choice) => choice.food_id))];
    const keptForLater = (place: number, food: FoodId): boolean => part.picks.some((pick, at) => at > place && pick === food && !settled.has(at));
    const foods = Array.from({ length: count }, (_, place): FoodId | null => {
      const swap = settled.get(place);
      if (swap !== undefined) {
        return swap;
      }
      const own = part.picks[place];
      if (own === undefined && part.optional) {
        // It was left empty: what a swap or "Leave out" puts aside elsewhere must not turn up here.
        return null;
      }
      const food = own !== undefined && !used.has(own) ? own : next.find((id) => !used.has(id) && !keptForLater(place, id));
      if (food === undefined) {
        return null;
      }
      used.add(food);
      return food;
    });
    return {
      part,
      places: foods.map((food, place) => ({
        key: keyOf(part, place),
        choice: food === null ? null : (allowed.get(food) ?? null),
        swapped: settled.has(place),
        options: part.choices.filter((choice) => choice.food_id === food || !foods.includes(choice.food_id)),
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
