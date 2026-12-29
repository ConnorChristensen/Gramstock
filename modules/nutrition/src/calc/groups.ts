// Which food group a food is in (I3): the household's answer for the food, else the answer its categories give it (B6),
// else what the match rules say, unconfirmed. Categories that disagree give no answer until the food has its own.
import type { FoodId } from "@gramstock/shared/ids";
import { resolveInherited } from "@gramstock/shared/inheritance";
import type { Ancestor } from "@gramstock/shared/inheritance";
import type { MatchRule } from "../data/food-group-matches.ts";

export type Membership =
  /** `from` is the category that said so, when one did. */
  | { readonly basis: "own" | "category"; readonly in_group: boolean; readonly from: FoodId | null }
  /** A guess nobody has confirmed. */
  | { readonly basis: "rule"; readonly in_group: boolean }
  | { readonly basis: "none"; readonly in_group: false }
  | { readonly basis: "conflict"; readonly in_group: null };

/** What the rules say of a food with these source categories: the highest priority wins, and "no" a tie. */
export function matchRules(categories: readonly string[], rules: readonly MatchRule[]): boolean | null {
  const held = new Set(categories);
  const [first] = rules.filter((rule) => held.has(rule.value)).sort((a, b) => b.priority - a.priority || Number(a.in_group) - Number(b.in_group));
  return first?.in_group ?? null;
}

export interface MembershipInput {
  readonly food: FoodId;
  /** The household's answers about this group, by food or category, those of archived categories left out. */
  readonly answers: ReadonlyMap<FoodId, boolean>;
  readonly ancestors: readonly Ancestor[];
  /** The category picked for this food when they disagree. */
  readonly choice?: FoodId | undefined;
  readonly categories: readonly string[];
  readonly rules: readonly MatchRule[];
}

export function membershipOf(input: MembershipInput): Membership {
  const resolved = resolveInherited({ food: input.food, ancestors: input.ancestors, values: input.answers, choice: input.choice });
  switch (resolved.kind) {
    case "own":
      return { basis: "own", in_group: resolved.value, from: null };
    case "inherited":
    case "chosen":
      return { basis: "category", in_group: resolved.value, from: resolved.from };
    case "conflict":
      return { basis: "conflict", in_group: null };
    case "unset": {
      const matched = matchRules(input.categories, input.rules);
      return matched === null ? { basis: "none", in_group: false } : { basis: "rule", in_group: matched };
    }
  }
}
