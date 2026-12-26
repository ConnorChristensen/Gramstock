// The nutrients Gramstock knows, by code (B3), in the order they are listed. They are here rather than in the nutrition
// contract because a source's suggestion (`barcode-lookup.ts`) names them too. Units and limits are nutrition's.
import { z } from "zod";

export const NutrientCode = z.enum(["energy_kcal", "protein", "carbohydrate", "fat", "fibre", "sugars", "saturated_fat", "salt"]);
export type NutrientCode = z.infer<typeof NutrientCode>;
