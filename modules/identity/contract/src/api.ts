// The identity operations as other code sees them (ERD section 3). The module implements it (`createIdentity` in
// `src/`). Every operation takes the request context. Reads need `identity:read`, writes `identity:write`;
// only an organiser (the `owner` role) changes the household or anyone else.
import type { ListEventsInput } from "@gramstock/shared/events";
import type { RequestContext } from "@gramstock/shared/request-context";
import type { IdentityEvent } from "./events.ts";
import type { AddPersonInput, CreateInviteInput, InviteIdInput, ListPeopleInput, PersonIdInput, UpdateHouseholdInput, UpdatePersonInput } from "./inputs.ts";
import type { HouseholdRecord, InviteView, NewInvite, PersonRecord } from "./records.ts";

export interface Identity {
  getHousehold(context: RequestContext): Promise<HouseholdRecord>;
  /** Its name and time zone. Refused with `changed_since_read` if it changed after `expected_updated_at`. */
  updateHousehold(context: RequestContext, input: UpdateHouseholdInput): Promise<HouseholdRecord>;

  /** The person asking: who "you" are on a screen, and whether an organiser. */
  getMe(context: RequestContext): Promise<PersonRecord>;
  /** Everyone in the household, the longest there first. Removed people only when asked. */
  listPeople(context: RequestContext, input: ListPeopleInput): Promise<PersonRecord[]>;
  /** One person, removed ones too. */
  getPerson(context: RequestContext, input: PersonIdInput): Promise<PersonRecord>;
  /** A5: adds someone without a login, as a member, with a colour of their own (A11). Repeat-safe. */
  addPerson(context: RequestContext, input: AddPersonInput): Promise<PersonRecord>;
  /** A name is an organiser's to change; a colour only its person's (A11). */
  updatePerson(context: RequestContext, input: UpdatePersonInput): Promise<PersonRecord>;
  /** A2: removes a person from the lists (ERD rule 6.3). Repeating it changes nothing. */
  archivePerson(context: RequestContext, input: PersonIdInput): Promise<PersonRecord>;

  /** A2: the links not yet used, expired or withdrawn, oldest first. Organisers only. */
  listInvites(context: RequestContext): Promise<InviteView[]>;
  /**
   * A1, A2: makes a link that works once, for 7 days, ending any other unused one for the same person. Asked again
   * with the ID of an unused link, it replaces that link's token. Organisers only.
   */
  createInvite(context: RequestContext, input: CreateInviteInput): Promise<NewInvite>;
  /** A2: ends an unused link. Repeating it, or withdrawing a used one, changes nothing. Organisers only. */
  withdrawInvite(context: RequestContext, input: InviteIdInput): Promise<void>;

  /** ERD section 12: the events after `after`, oldest first. */
  listEvents(context: RequestContext, input: ListEventsInput): Promise<IdentityEvent[]>;
}
