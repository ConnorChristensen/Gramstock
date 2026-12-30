// Publishing the ai events (ERD section 12, rule 6.11).
import { AiEvent } from "@gramstock/ai-contract/events";
import type { AiEventDraft } from "@gramstock/ai-contract/events";
import type { AiTransaction } from "@gramstock/ai-contract/storage";
import type { Timestamp } from "@gramstock/shared/dates";
import { envelopeOf } from "@gramstock/shared/events";
import type { EventRecord } from "@gramstock/shared/events";
import { EventId, newId } from "@gramstock/shared/ids";

export async function publish(tx: AiTransaction, at: Timestamp, draft: AiEventDraft): Promise<void> {
  await tx.insertEvent({ id: newId(EventId), type: draft.type, subject: draft.subject, data: draft.data, occurred_at: at });
}

export function eventOf(row: EventRecord): AiEvent {
  return AiEvent.parse(envelopeOf("ai", row));
}
