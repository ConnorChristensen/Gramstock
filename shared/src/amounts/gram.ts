// Grams: the unit of a food whose measure is `g`. Built by `makeUnit`; see `shared.ts`.
import { z } from "zod";
import { makeUnit } from "./shared.ts";

/** Whole thousandths of a gram. */
export const Grams = z.int().nonnegative().brand<"Grams">();
export type Grams = z.infer<typeof Grams>;

/** Grams: `gram.of(1.3)`, `gram.add(a, b)`, `gram.subtract(a, b)`, `gram.onTheWire`. */
export const gram = makeUnit<Grams>(Grams);
