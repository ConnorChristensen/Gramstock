// Publishing stock's events (ERD section 12, rule 6.12): every change a household can see saves one event
// in the transaction that makes the change, so a crash can never keep a change and lose its event, and a
// repeated request that changes nothing publishes nothing. Reading them is `listEvents`.
import { StockEvent } from "@gramstock/stock-contract/events";
import type { StockEventDraft } from "@gramstock/stock-contract/events";
import type { StockTransaction } from "@gramstock/stock-contract/storage";
import type { Timestamp } from "@gramstock/shared/dates";
import { envelopeOf } from "@gramstock/shared/events";
import type { EventRecord } from "@gramstock/shared/events";
import { EventId, newId } from "@gramstock/shared/ids";
import type { HouseholdId } from "@gramstock/shared/ids";

/** Saves an event for `household`, as part of the transaction `tx`. */
export async function publish(tx: StockTransaction, household: HouseholdId, at: Timestamp, draft: StockEventDraft): Promise<void> {
  const row: EventRecord = {
    id: newId(EventId),
    household_id: household,
    type: draft.type,
    subject: draft.subject,
    data: draft.data,
    occurred_at: at,
  };
  await tx.insertEvent(row);
}

/** A saved event as the envelope receivers get, checked against the contract on the way out. */
export function eventOf(row: EventRecord): StockEvent {
  return StockEvent.parse(envelopeOf("stock", row));
}
