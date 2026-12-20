// Millilitres: the unit of a food whose measure is `ml`. Built by `makeUnit`; see `shared.ts`.
import { z } from "zod";
import { makeUnit } from "./shared.ts";

/** Whole thousandths of a millilitre. */
export const Millilitres = z.int().nonnegative().brand<"Millilitres">();
export type Millilitres = z.infer<typeof Millilitres>;

/** Millilitres, with the same operations as `gram`: `millilitre.of(500)` and the rest. */
export const millilitre = makeUnit<Millilitres>(Millilitres);

/** A teaspoon is 5 ml, built in for every food (B7a). */
export const TEASPOON: Millilitres = millilitre.of(5);
/** A tablespoon is 15 ml, built in for every food (B7a). */
export const TABLESPOON: Millilitres = millilitre.of(15);
