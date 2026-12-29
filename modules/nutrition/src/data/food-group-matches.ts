// The built-in rules that pre-fill food groups (I3): Open Food Facts category codes, the higher priority winning. There
// are no words to match in a food's name: the only list at hand in English and Dutch is under a licence that would bind
// this one (decisions/nutrition-and-planning.md).
import { z } from "zod";
import { FoodGroupCode } from "@gramstock/nutrition-contract/limits";
import file from "./food-group-matches.json" with { type: "json" };

const MatchRule = z.object({ food_group: FoodGroupCode, kind: z.enum(["off_category"]), value: z.string().min(1), in_group: z.boolean(), priority: z.int() });
export type MatchRule = z.infer<typeof MatchRule>;

export const MATCH_RULES: readonly MatchRule[] = z.object({ source: z.string(), read: z.iso.date(), rules: z.array(MatchRule) }).parse(file).rules;
