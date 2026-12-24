// Publishing the planner events (ERD section 12, rule 6.11): every change a household can see saves one event in
// the transaction that makes it, and a repeated request that changes nothing publishes nothing.
import { PlannerEvent } from "@gramstock/planner-contract/events";
import type { PlannerEventDraft } from "@gramstock/planner-contract/events";
import type { PlannerTransaction } from "@gramstock/planner-contract/storage";
import type { Timestamp } from "@gramstock/shared/dates";
import { envelopeOf } from "@gramstock/shared/events";
import type { EventRecord } from "@gramstock/shared/events";
import { EventId, newId } from "@gramstock/shared/ids";

export async function publish(tx: PlannerTransaction, at: Timestamp, draft: PlannerEventDraft): Promise<void> {
  await tx.insertEvent({ id: newId(EventId), type: draft.type, subject: draft.subject, data: draft.data, occurred_at: at });
}

/** A saved event as the envelope receivers get, checked against the contract on the way out. */
export function eventOf(row: EventRecord): PlannerEvent {
  return PlannerEvent.parse(envelopeOf("planner", row));
}
