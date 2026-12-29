// The built-in guideline (I2): WHO's healthy diet recommendations for adults, as a versioned file with a source per
// rule. It fills each person's limits and food-group minimum; after that their own rows count. A new version is a new
// file, and the old one stays, as saved days name the version they were judged by.
import { z } from "zod";
import { FoodGroupCode, LimitCode } from "@gramstock/nutrition-contract/limits";
import who202601 from "./guideline-who-2026-01.json" with { type: "json" };

const Guideline = z.object({
  code: z.string(),
  version: z.string(),
  sources: z.array(z.object({ title: z.string(), url: z.url(), read: z.iso.date() })).min(1),
  food_groups: z.array(z.object({ code: FoodGroupCode, excludes: z.string(), source: z.url() })),
  rules: z.array(z.object({ limit: LimitCode, amount: z.number().positive(), source: z.url() })),
});

/** The version in force. */
export const GUIDELINE = Guideline.parse(who202601);
