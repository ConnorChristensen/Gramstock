// The rule for settings that flow down the food tree (ERD section 7, B6), as a pure function so every
// module applies it the same way. Each module keeps its own values (shelf life, food group, density, …)
// and asks catalog for a food's `ancestors`; this function decides which value applies:
//   1. the food's own value, if set;
//   2. else the nearest category that sets it (fewest steps up the tree);
//   3. if two or more of those at that distance disagree, the one the household picked for this food
//      and this setting (catalog_inheritance_choice);
//   4. if they disagree and nobody has picked, a conflict: the setting has no value until someone picks.
// Each setting is resolved on its own: call this once per setting (for shelf life, once per field).
import type { FoodId } from "./ids.ts";

/** A category above a food, and how many steps up the tree it is (a parent is 1, a grandparent 2). */
export interface Ancestor {
  readonly category: FoodId;
  readonly distance: number;
}

/** What went wrong with the input. Codes, not sentences. */
export type InheritanceErrorCode = "invalid_distance" | "food_is_its_own_ancestor";

export class InheritanceError extends Error {
  readonly code: InheritanceErrorCode;
  constructor(code: InheritanceErrorCode) {
    super(code);
    this.name = "InheritanceError";
    this.code = code;
  }
}

export interface ResolveInput<Value> {
  /** The food whose setting is wanted. */
  readonly food: FoodId;
  /** Every category above the food, with its distance. A category reached by two paths may be listed
   *  twice: its shortest distance counts. */
  readonly ancestors: readonly Ancestor[];
  /** The values set in this module for this one setting, by food or category. A food missing from it is unset. */
  readonly values: ReadonlyMap<FoodId, Value>;
  /** The category the household picked for this food and this setting, if it did. */
  readonly choice?: FoodId | undefined;
  /** Whether two values are the same. Defaults to comparing plain data (numbers, text, arrays, objects) by content. */
  readonly equals?: ((a: Value, b: Value) => boolean) | undefined;
}

export interface Candidate<Value> {
  readonly category: FoodId;
  readonly value: Value;
}

export type Resolved<Value> =
  /** The food has its own value. */
  | { readonly kind: "own"; readonly value: Value }
  /** The nearest categories that set it all give this value (`from` is one of them, the lowest ID). */
  | { readonly kind: "inherited"; readonly value: Value; readonly from: FoodId; readonly distance: number }
  /** The nearest categories disagreed and the household picked `from`. */
  | { readonly kind: "chosen"; readonly value: Value; readonly from: FoodId; readonly distance: number }
  /** The nearest categories disagree and nobody has picked: no value until someone does. `staleChoice` is a
   *  pick that is no longer one of the candidates (the tree changed); it is ignored, never applied. */
  | {
      readonly kind: "conflict";
      readonly distance: number;
      readonly candidates: readonly Candidate<Value>[];
      readonly staleChoice: FoodId | null;
    }
  /** Neither the food nor any category above it sets it. */
  | { readonly kind: "unset" };

/** Content equality for plain data: numbers, text, booleans, null, arrays and plain objects. */
function isSameData(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) {
    return true;
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, index) => isSameData(item, b[index]));
  }
  if (typeof a === "object" && typeof b === "object" && a !== null && b !== null && !Array.isArray(a) && !Array.isArray(b)) {
    const aKeys = Object.keys(a);
    const bKeys = Object.keys(b);
    return aKeys.length === bKeys.length && aKeys.every((key) => key in b && isSameData(Reflect.get(a, key), Reflect.get(b, key)));
  }
  return false;
}

/** The shortest distance of each category, so a category on two paths counts once. */
function shortestDistances(food: FoodId, ancestors: readonly Ancestor[]): Map<FoodId, number> {
  const shortest = new Map<FoodId, number>();
  for (const { category, distance } of ancestors) {
    if (!Number.isInteger(distance) || distance < 1) {
      throw new InheritanceError("invalid_distance");
    }
    if (category === food) {
      throw new InheritanceError("food_is_its_own_ancestor");
    }
    const known = shortest.get(category);
    if (known === undefined || distance < known) {
      shortest.set(category, distance);
    }
  }
  return shortest;
}

/** Works out which value of one setting applies to a food. */
export function resolveInherited<Value>(input: ResolveInput<Value>): Resolved<Value> {
  const { food, ancestors, values, choice } = input;
  const equals = input.equals ?? isSameData;

  const own = values.get(food);
  const distances = shortestDistances(food, ancestors); // checks the input even when the food has its own value
  if (own !== undefined) {
    return { kind: "own", value: own };
  }

  // Only categories that set the value compete: a nearer category that leaves it unset doesn't block a farther one.
  const setters: { category: FoodId; value: Value; distance: number }[] = [];
  for (const [category, distance] of distances) {
    const value = values.get(category);
    if (value !== undefined) {
      setters.push({ category, value, distance });
    }
  }
  if (setters.length === 0) {
    return { kind: "unset" };
  }

  const nearest = Math.min(...setters.map((setter) => setter.distance));
  const tied = setters.filter((setter) => setter.distance === nearest).sort((a, b) => (a.category < b.category ? -1 : 1));
  const [first] = tied;
  if (first === undefined) {
    return { kind: "unset" }; // unreachable: setters is not empty
  }

  if (tied.every((candidate) => equals(candidate.value, first.value))) {
    return { kind: "inherited", value: first.value, from: first.category, distance: nearest };
  }

  const picked = tied.find((candidate) => candidate.category === choice);
  if (picked !== undefined) {
    return { kind: "chosen", value: picked.value, from: picked.category, distance: nearest };
  }
  return {
    kind: "conflict",
    distance: nearest,
    candidates: tied.map(({ category, value }) => ({ category, value })),
    staleChoice: choice ?? null,
  };
}
