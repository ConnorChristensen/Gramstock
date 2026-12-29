// The answers as JSON carries them: values as plain numbers instead of whole thousandths.
import { z } from "zod";
import { toNumber, WireAmount } from "@gramstock/shared/amounts/shared";
import { FoodDefaults, FoodValues } from "./inputs.ts";

export const FoodValuesWire = FoodValues.extend({
  values: z.array(FoodValues.shape.values.element.extend({ per_100: WireAmount })),
});
export type FoodValuesWire = z.infer<typeof FoodValuesWire>;

export const FoodDefaultsWire = FoodDefaults.extend({ values: FoodValuesWire.shape.values });
export type FoodDefaultsWire = z.infer<typeof FoodDefaultsWire>;

export function foodDefaultsToWire(defaults: FoodDefaults): FoodDefaultsWire {
  return { ...defaults, values: defaults.values.map((value) => ({ ...value, per_100: toNumber(value.per_100) })) };
}

export function foodValuesToWire(values: FoodValues): FoodValuesWire {
  return { ...values, values: values.values.map((value) => ({ ...value, per_100: toNumber(value.per_100) })) };
}
