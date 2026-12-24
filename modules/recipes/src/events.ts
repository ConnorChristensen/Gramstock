// Publishing the recipes events (ERD section 12, rule 6.11): every change a household can see saves one event in
// the transaction that makes it, and a repeated request that changes nothing publishes nothing.
import { RecipesEvent } from "@gramstock/recipes-contract/events";
import type { RecipesEventDraft } from "@gramstock/recipes-contract/events";
import type { RecipesTransaction } from "@gramstock/recipes-contract/storage";
import type { Timestamp } from "@gramstock/shared/dates";
import { envelopeOf } from "@gramstock/shared/events";
import type { EventRecord } from "@gramstock/shared/events";
import { EventId, newId } from "@gramstock/shared/ids";

export async function publish(tx: RecipesTransaction, at: Timestamp, draft: RecipesEventDraft): Promise<void> {
  await tx.insertEvent({ id: newId(EventId), type: draft.type, subject: draft.subject, data: draft.data, occurred_at: at });
}

/** A saved event as the envelope receivers get, checked against the contract on the way out. */
export function eventOf(row: EventRecord): RecipesEvent {
  return RecipesEvent.parse(envelopeOf("recipes", row));
}
