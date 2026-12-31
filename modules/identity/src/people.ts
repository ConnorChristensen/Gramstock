// What the operations on people share: who is current, names that are one person's alone, and colours (A11).
import type { PersonName, PersonRecord } from "@gramstock/identity-contract/records";
import type { IdentityTransaction } from "@gramstock/identity-contract/storage";
import type { PersonId } from "@gramstock/shared/ids";
import { PERSON_COLOURS } from "@gramstock/shared/person-colour";
import type { PersonColour } from "@gramstock/shared/person-colour";
import { fail } from "./support.ts";

/** The people not removed. */
export async function currentPeople(tx: IdentityTransaction): Promise<PersonRecord[]> {
  return (await tx.listPeople()).filter((person) => person.archived_at === null);
}

/** Names that differ only in capitals are the same name. */
export function caseless(name: string): string {
  return name.toUpperCase().toLowerCase();
}

export async function requireFreeName(tx: IdentityTransaction, name: PersonName, self: PersonId | null): Promise<void> {
  const holder = (await currentPeople(tx)).find((person) => person.id !== self && caseless(person.display_name) === caseless(name));
  if (holder !== undefined) {
    fail({ code: "name_in_use", person_id: holder.id });
  }
}

/** A11: the colour the fewest current people have, the first of them on a tie. So nobody shares one until all six are taken. */
export async function freeColour(tx: IdentityTransaction): Promise<PersonColour> {
  const people = await currentPeople(tx);
  const users = (colour: PersonColour): number => people.filter((person) => person.colour === colour).length;
  return PERSON_COLOURS.reduce<PersonColour>((best, colour) => (users(colour) < users(best) ? colour : best), PERSON_COLOURS[0]);
}

export async function personRow(tx: IdentityTransaction, id: PersonId): Promise<PersonRecord> {
  return (await tx.getPerson(id)) ?? fail({ code: "person_not_found", person_id: id });
}
