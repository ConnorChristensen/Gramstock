// Publishing the identity events (ERD section 12, rule 6.11): every change a household can see saves one event in
// the transaction that makes it, and a repeated request that changes nothing publishes nothing.
import { IdentityEvent } from "@gramstock/identity-contract/events";
import type { IdentityEventDraft } from "@gramstock/identity-contract/events";
import type { IdentityTransaction } from "@gramstock/identity-contract/storage";
import type { Timestamp } from "@gramstock/shared/dates";
import { envelopeOf } from "@gramstock/shared/events";
import type { EventRecord } from "@gramstock/shared/events";
import { EventId, newId } from "@gramstock/shared/ids";

export async function publish(tx: IdentityTransaction, at: Timestamp, draft: IdentityEventDraft): Promise<void> {
  await tx.insertEvent({ id: newId(EventId), type: draft.type, subject: draft.subject, data: draft.data, occurred_at: at });
}

/** A saved event as the envelope receivers get, checked against the contract on the way out. */
export function eventOf(row: EventRecord): IdentityEvent {
  return IdentityEvent.parse(envelopeOf("identity", row));
}
