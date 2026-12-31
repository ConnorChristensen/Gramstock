// The identity module's rules (docs/features/a-accounts-and-households): the one household of the instance (A6), the
// people in it, their logins and the one-time links that make them (A1, A2). Anyone may read; only an organiser (the
// `owner` role) changes the household or anyone else, and makes links; a colour is its person's alone (A11).
// Signing in and using a link are in `accounts.ts`.
import type { Identity } from "@gramstock/identity-contract/api";
import { AddPersonInput, CreateInviteInput, InviteIdInput, ListPeopleInput, PersonIdInput, SetUpInput, UpdateHouseholdInput, UpdatePersonInput } from "@gramstock/identity-contract/inputs";
import type { PasswordHasher } from "@gramstock/identity-contract/passwords";
import type { PersonRecord } from "@gramstock/identity-contract/records";
import type { IdentityStorage } from "@gramstock/identity-contract/storage";
import { timestampFromMillis, timestampToMillis } from "@gramstock/shared/dates";
import type { TimeZone, Timestamp } from "@gramstock/shared/dates";
import { EVENT_RETENTION_DAYS, ListEventsInput } from "@gramstock/shared/events";
import { HouseholdId, newId } from "@gramstock/shared/ids";
import { hashToken, newToken } from "@gramstock/shared/tokens";
import type { PersonId } from "@gramstock/shared/ids";
import { personOf } from "@gramstock/shared/request-context";
import type { RequestContext, Role } from "@gramstock/shared/request-context";
import { accountOperations } from "./accounts.ts";
import type { AccountOperations } from "./accounts.ts";
import { eventOf, publish } from "./events.ts";
import { issueInvite, unused, viewOf, withdraw, withdrawWhere } from "./invites.ts";
import { currentPeople, freeColour, personRow, requireFreeName } from "./people.ts";
import { fail, nextVersion, parseInput, requirePermission } from "./support.ts";

export interface IdentityOptions {
  readonly storage: IdentityStorage;
  readonly passwords: PasswordHasher;
  /** Waits, to slow down guessing (A1). Tests record it instead. */
  readonly sleep: (milliseconds: number) => Promise<void>;
  /** The time, as a timestamp. Tests set it. */
  readonly now?: () => Timestamp;
}

/** What the host needs to build a person's request context (ERD section 12). */
export interface ContextFacts {
  readonly time_zone: TimeZone;
  readonly role: Role;
}

/** The identity module, plus what only the host calls. None of these takes a request context: there is none yet. */
export interface IdentityModule extends Identity, AccountOperations {
  /** Makes the household, and its first person, an organiser, if it has nobody. Never changes what is. */
  setUp(input: SetUpInput): Promise<void>;
  /** Null if the household isn't set up, or the person isn't in it. */
  contextFacts(person: PersonId): Promise<ContextFacts | null>;
  /** Deletes the sessions that have expired; returns how many. */
  pruneSessions(): Promise<number>;
  /** Deletes the events older than 30 days; returns how many. */
  pruneEvents(): Promise<number>;
}

function systemNow(): Timestamp {
  return timestampFromMillis(Date.now());
}

function requireOwner(context: RequestContext): void {
  if (context.role !== "owner") {
    fail({ code: "owner_only" });
  }
}

export function createIdentity(options: IdentityOptions): IdentityModule {
  const { storage } = options;
  const now = options.now ?? systemNow;

  return {
    ...accountOperations({ storage, passwords: options.passwords, now, sleep: options.sleep }),

    async setUp(raw) {
      const input = parseInput(SetUpInput, raw);
      await storage.transaction(async (tx) => {
        const stamp = now();
        if ((await tx.getHousehold()) === null) {
          const id = newId(HouseholdId);
          await tx.insertHousehold({ id, ...input.household, created_at: stamp, updated_at: stamp });
          await publish(tx, stamp, { type: "identity.household.created", subject: id, data: {} });
        }
        if ((await tx.listPeople()).length === 0) {
          const { id, display_name } = input.person;
          await tx.insertPerson({ id, user_id: null, display_name, colour: await freeColour(tx), role: "owner", archived_at: null, created_at: stamp, updated_at: stamp });
          await publish(tx, stamp, { type: "identity.person.created", subject: id, data: {} });
        }
      });
    },

    contextFacts(person) {
      return storage.transaction(async (tx) => {
        const household = await tx.getHousehold();
        const row = await tx.getPerson(person);
        return household === null || row === null || row.archived_at !== null ? null : { time_zone: household.time_zone, role: row.role };
      });
    },

    async getHousehold(context) {
      requirePermission(context, "identity:read");
      return storage.transaction(async (tx) => (await tx.getHousehold()) ?? fail({ code: "household_not_found" }));
    },

    async updateHousehold(context, raw) {
      requirePermission(context, "identity:write");
      requireOwner(context);
      const input = parseInput(UpdateHouseholdInput, raw);
      return storage.transaction(async (tx) => {
        const existing = (await tx.getHousehold()) ?? fail({ code: "household_not_found" });
        // The same again (a retry of an edit that went through) changes nothing and needs no version.
        if (existing.name === input.name && existing.time_zone === input.time_zone) {
          return existing;
        }
        if (existing.updated_at !== input.expected_updated_at) {
          fail({ code: "changed_since_read", id: existing.id, current_updated_at: existing.updated_at });
        }
        const stamp = now();
        const row = { ...existing, name: input.name, time_zone: input.time_zone, updated_at: nextVersion(stamp, existing.updated_at) };
        await tx.updateHousehold(row);
        await publish(tx, stamp, { type: "identity.household.changed", subject: row.id, data: {} });
        return row;
      });
    },

    async getMe(context) {
      requirePermission(context, "identity:read");
      return storage.transaction((tx) => personRow(tx, personOf(context)));
    },

    async listPeople(context, raw) {
      requirePermission(context, "identity:read");
      const input = parseInput(ListPeopleInput, raw);
      return storage.transaction(async (tx) => (input.include_removed ? tx.listPeople() : currentPeople(tx)));
    },

    async getPerson(context, raw) {
      requirePermission(context, "identity:read");
      const input = parseInput(PersonIdInput, raw);
      return storage.transaction((tx) => personRow(tx, input.id));
    },

    async addPerson(context, raw) {
      requirePermission(context, "identity:write");
      requireOwner(context);
      const input = parseInput(AddPersonInput, raw);
      return storage.transaction(async (tx) => {
        const existing = await tx.getPerson(input.id);
        if (existing !== null) {
          if (existing.display_name === input.display_name && existing.user_id === null && existing.archived_at === null) {
            return existing;
          }
          fail({ code: "id_in_use", id: input.id });
        }
        await requireFreeName(tx, input.display_name, input.id);
        const stamp = now();
        const row: PersonRecord = {
          id: input.id,
          user_id: null,
          display_name: input.display_name,
          colour: await freeColour(tx),
          role: "member",
          archived_at: null,
          created_at: stamp,
          updated_at: stamp,
        };
        await tx.insertPerson(row);
        await publish(tx, stamp, { type: "identity.person.created", subject: row.id, data: {} });
        return row;
      });
    },

    async updatePerson(context, raw) {
      requirePermission(context, "identity:write");
      const input = parseInput(UpdatePersonInput, raw);
      return storage.transaction(async (tx) => {
        const existing = await personRow(tx, input.id);
        if (existing.archived_at !== null) {
          fail({ code: "person_archived", person_id: input.id });
        }
        const renamed = existing.display_name !== input.display_name;
        const recoloured = existing.colour !== input.colour;
        if (!renamed && !recoloured) {
          return existing;
        }
        if (renamed) {
          requireOwner(context);
        }
        if (recoloured && context.person !== input.id) {
          fail({ code: "not_your_colour", person_id: input.id });
        }
        if (existing.updated_at !== input.expected_updated_at) {
          fail({ code: "changed_since_read", id: input.id, current_updated_at: existing.updated_at });
        }
        await requireFreeName(tx, input.display_name, input.id);
        const stamp = now();
        const row = { ...existing, display_name: input.display_name, colour: input.colour, updated_at: nextVersion(stamp, existing.updated_at) };
        await tx.updatePerson(row);
        await publish(tx, stamp, { type: "identity.person.changed", subject: row.id, data: {} });
        return row;
      });
    },

    async archivePerson(context, raw) {
      requirePermission(context, "identity:write");
      requireOwner(context);
      const input = parseInput(PersonIdInput, raw);
      return storage.transaction(async (tx) => {
        const existing = await personRow(tx, input.id);
        if (existing.archived_at !== null) {
          return existing;
        }
        if (input.id === context.person) {
          fail({ code: "cannot_remove_self" });
        }
        if (existing.role === "owner" && (await currentPeople(tx)).filter((person) => person.role === "owner").length === 1) {
          fail({ code: "last_owner", person_id: input.id });
        }
        const stamp = now();
        const row = { ...existing, archived_at: stamp, updated_at: nextVersion(stamp, existing.updated_at) };
        await tx.updatePerson(row);
        // A2: signed out at once. Their own links end, and those they made for others, which they may have kept.
        if (row.user_id !== null) {
          await tx.deleteSessionsOfUser(row.user_id, null);
        }
        await withdrawWhere(tx, stamp, (invite) => invite.for_person_id === row.id || invite.invited_by === row.id);
        await publish(tx, stamp, { type: "identity.person.archived", subject: row.id, data: {} });
        return row;
      });
    },

    async listInvites(context) {
      requirePermission(context, "identity:read");
      requireOwner(context);
      const stamp = now();
      return storage.transaction(async (tx) => (await tx.listInvites()).filter((invite) => unused(invite, stamp)).map(viewOf));
    },

    async createInvite(context, raw) {
      requirePermission(context, "identity:write");
      requireOwner(context);
      const input = parseInput(CreateInviteInput, raw);
      const token = newToken();
      const tokenHash = await hashToken(token);
      const invite = await storage.transaction((tx) => issueInvite(tx, now(), { ...input, invited_by: context.person, token_hash: tokenHash }));
      return { invite, token };
    },

    async withdrawInvite(context, raw) {
      requirePermission(context, "identity:write");
      requireOwner(context);
      const input = parseInput(InviteIdInput, raw);
      await storage.transaction(async (tx) => {
        const existing = (await tx.getInvite(input.id)) ?? fail({ code: "invite_not_found", invite_id: input.id });
        await withdraw(tx, now(), existing);
      });
    },

    async listEvents(context, raw) {
      requirePermission(context, "identity:read");
      const input = parseInput(ListEventsInput, raw);
      const rows = await storage.transaction((tx) => tx.listEvents(input.after, input.limit));
      return rows.map(eventOf);
    },

    pruneSessions() {
      const stamp = now();
      return storage.transaction((tx) => tx.deleteSessionsExpiredBefore(stamp));
    },

    pruneEvents() {
      const cutoff = timestampFromMillis(timestampToMillis(now()) - EVENT_RETENTION_DAYS * 86_400_000);
      return storage.transaction((tx) => tx.deleteEventsBefore(cutoff));
    },
  };
}
