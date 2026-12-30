// The shopping operations as other code sees them (ERD section 3). The module implements it (`createShopping` in
// `src/`). Every operation takes the request context. Reads need `shopping:read`, writes `shopping:write`; anyone in
// the household may do either (G1).
import type { ListEventsInput } from "@gramstock/shared/events";
import type { RequestContext } from "@gramstock/shared/request-context";
import type { ShoppingEvent } from "./events.ts";
import type { AddEntryInput, ClearTickedInput, EntryIdInput, UpdateEntryInput } from "./inputs.ts";
import type { EntryRecord } from "./records.ts";

export interface Shopping {
  /** G1: what is on the list, ticked or not, the longest there first. */
  listEntries(context: RequestContext): Promise<EntryRecord[]>;
  /** G4: adds a food or free text. Repeat-safe. */
  addEntry(context: RequestContext, input: AddEntryInput): Promise<EntryRecord>;
  /** Changes a food's amount or a free entry's words. Refused with `changed_since_read` if it changed after `expected_updated_at`. */
  updateEntry(context: RequestContext, input: UpdateEntryInput): Promise<EntryRecord>;
  /** G5: ticks. Ticking a ticked entry succeeds and keeps the first person and time. */
  tickEntry(context: RequestContext, input: EntryIdInput): Promise<EntryRecord>;
  untickEntry(context: RequestContext, input: EntryIdInput): Promise<EntryRecord>;
  /** Takes an entry off the list. Repeating it changes nothing. */
  removeEntry(context: RequestContext, input: EntryIdInput): Promise<void>;
  /** Removes those of these entries that are ticked. Repeating it changes nothing. */
  clearTicked(context: RequestContext, input: ClearTickedInput): Promise<void>;

  /** ERD section 12: the events after `after`, oldest first. */
  listEvents(context: RequestContext, input: ListEventsInput): Promise<ShoppingEvent[]>;
}
