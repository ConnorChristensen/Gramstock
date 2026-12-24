// A person's colour (A11): one of six names, not a colour code, so that each theme can draw it readably. It is
// here rather than in identity's contract because the shared `ui/` draws it and can't import a module.
import { z } from "zod";

/** In the order they are offered, and given out to new people. */
export const PERSON_COLOURS = ["blue", "green", "yellow", "orange", "pink", "violet"] as const;

export const PersonColour = z.enum(PERSON_COLOURS);
export type PersonColour = z.infer<typeof PersonColour>;
