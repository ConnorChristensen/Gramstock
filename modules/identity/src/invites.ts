// The one-time links (A1, A2): making, replacing and withdrawing them. A link works once, until it expires or is
// withdrawn, and there is one unused link per person.
import type { InvitePurpose, InviteRecord, InviteView } from "@gramstock/identity-contract/records";
import type { IdentityTransaction } from "@gramstock/identity-contract/storage";
import { timestampFromMillis, timestampToMillis } from "@gramstock/shared/dates";
import type { Timestamp } from "@gramstock/shared/dates";
import type { InviteId, PersonId } from "@gramstock/shared/ids";
import { publish } from "./events.ts";
import { personRow } from "./people.ts";
import { fail, nextVersion } from "./support.ts";

const LINK_DAYS = 7;

export function unused(invite: InviteRecord, now: Timestamp): boolean {
  return invite.accepted_at === null && invite.withdrawn_at === null && timestampToMillis(invite.expires_at) > timestampToMillis(now);
}

export function viewOf({ id, invited_by, purpose, for_person_id, expires_at, created_at }: InviteRecord): InviteView {
  return { id, invited_by, purpose, for_person_id, expires_at, created_at };
}

async function save(tx: IdentityTransaction, stamp: Timestamp, row: InviteRecord, change: Partial<InviteRecord>): Promise<InviteRecord> {
  const changed = { ...row, ...change, updated_at: nextVersion(stamp, row.updated_at) };
  await tx.updateInvite(changed);
  await publish(tx, stamp, { type: "identity.invite.changed", subject: row.id, data: {} });
  return changed;
}

/** Marks a link used. */
export async function use(tx: IdentityTransaction, stamp: Timestamp, invite: InviteRecord): Promise<void> {
  await save(tx, stamp, invite, { accepted_at: stamp });
}

/** Ends a link; one already used or withdrawn stays as it is. */
export async function withdraw(tx: IdentityTransaction, stamp: Timestamp, invite: InviteRecord): Promise<void> {
  if (invite.accepted_at === null && invite.withdrawn_at === null) {
    await save(tx, stamp, invite, { withdrawn_at: stamp });
  }
}

export async function withdrawWhere(tx: IdentityTransaction, stamp: Timestamp, which: (invite: InviteRecord) => boolean): Promise<void> {
  for (const invite of (await tx.listInvites()).filter(which)) {
    await withdraw(tx, stamp, invite);
  }
}

export interface InviteRequest {
  readonly id: InviteId;
  readonly purpose: InvitePurpose;
  readonly for_person_id: PersonId | null;
  readonly invited_by: PersonId | null;
  readonly token_hash: string;
}

export async function issueInvite(tx: IdentityTransaction, stamp: Timestamp, request: InviteRequest): Promise<InviteView> {
  const { id, purpose, for_person_id, invited_by, token_hash } = request;
  if (for_person_id !== null) {
    const person = await personRow(tx, for_person_id);
    if (person.archived_at !== null) {
      fail({ code: "person_archived", person_id: person.id });
    }
    if (purpose === "join" && person.user_id !== null) {
      fail({ code: "has_login", person_id: person.id });
    }
    if (purpose === "new_password" && person.user_id === null) {
      fail({ code: "no_login", person_id: person.id });
    }
  } else if (purpose === "new_password") {
    fail({ code: "invalid_input", field: "for_person_id", reason: "invalid_type" });
  }
  const expires_at = timestampFromMillis(timestampToMillis(stamp) + LINK_DAYS * 86_400_000);
  const existing = await tx.getInvite(id);
  if (existing !== null && (!unused(existing, stamp) || existing.purpose !== purpose || existing.for_person_id !== for_person_id)) {
    fail({ code: "id_in_use", id });
  }
  if (for_person_id !== null) {
    await withdrawWhere(tx, stamp, (other) => other.id !== id && other.for_person_id === for_person_id);
  }
  if (existing !== null) {
    return viewOf(await save(tx, stamp, existing, { token_hash, invited_by, expires_at }));
  }
  const row: InviteRecord = { id, invited_by, purpose, token_hash, for_person_id, expires_at, accepted_at: null, withdrawn_at: null, created_at: stamp, updated_at: stamp };
  await tx.insertInvite(row);
  await publish(tx, stamp, { type: "identity.invite.changed", subject: id, data: {} });
  return viewOf(row);
}
