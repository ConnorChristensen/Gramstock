// Publishing the shopping events (ERD section 12, rule 6.11): every change a household can see saves one event in
// the transaction that makes it, and a repeated request that changes nothing publishes nothing.
import { ShoppingEvent } from "@gramstock/shopping-contract/events";
import type { ShoppingEventDraft } from "@gramstock/shopping-contract/events";
import type { ShoppingTransaction } from "@gramstock/shopping-contract/storage";
import type { Timestamp } from "@gramstock/shared/dates";
import { envelopeOf } from "@gramstock/shared/events";
import type { EventRecord } from "@gramstock/shared/events";
import { EventId, newId } from "@gramstock/shared/ids";

export async function publish(tx: ShoppingTransaction, at: Timestamp, draft: ShoppingEventDraft): Promise<void> {
  await tx.insertEvent({ id: newId(EventId), type: draft.type, subject: draft.subject, data: draft.data, occurred_at: at });
}

/** A saved event as the envelope receivers get, checked against the contract on the way out. */
export function eventOf(row: EventRecord): ShoppingEvent {
  return ShoppingEvent.parse(envelopeOf("shopping", row));
}
