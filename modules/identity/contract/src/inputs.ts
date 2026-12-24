// The inputs of the identity operations. IDs are the caller's, so that sending a request again is the same request.
import { z } from "zod";
import { TimeZone, Timestamp } from "@gramstock/shared/dates";
import { PersonId } from "@gramstock/shared/ids";
import { PersonColour } from "@gramstock/shared/person-colour";
import { Locale } from "@gramstock/shared/request-context";
import { CountryCode, HouseholdName, PersonName } from "./records.ts";

export const UpdateHouseholdInput = z.object({
  name: HouseholdName,
  time_zone: TimeZone,
  expected_updated_at: Timestamp,
});
export type UpdateHouseholdInput = z.input<typeof UpdateHouseholdInput>;

export const ListPeopleInput = z.object({
  /** Removed people too, so that what they were part of can still name them. */
  include_removed: z.boolean().default(false),
});
export type ListPeopleInput = z.input<typeof ListPeopleInput>;

export const PersonIdInput = z.object({ id: PersonId });
export type PersonIdInput = z.input<typeof PersonIdInput>;

/** A5: someone without a login. */
export const AddPersonInput = z.object({ id: PersonId, display_name: PersonName });
export type AddPersonInput = z.input<typeof AddPersonInput>;

/** A person saved whole: the name and colour they should have now. */
export const UpdatePersonInput = z.object({
  id: PersonId,
  display_name: PersonName,
  colour: PersonColour,
  expected_updated_at: Timestamp,
});
export type UpdatePersonInput = z.input<typeof UpdatePersonInput>;

/** What the household and its first person start as. Only the host gives it, at a start. */
export const SetUpInput = z.object({
  household: z.object({ name: HouseholdName, time_zone: TimeZone, locale: Locale, country: CountryCode }),
  person: z.object({ id: PersonId, display_name: PersonName }),
});
export type SetUpInput = z.input<typeof SetUpInput>;
