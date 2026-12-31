// Signing in, sessions and using a link (A1, A2). None of these takes a request context: they are how there comes to
// be one, and only the host calls them. A password is hashed and checked outside storage transactions: every module
// shares one database connection, and a slow hash would hold them all up. So what a transaction finds after the hash
// is checked again. Passwords, tokens and hashes are never in an event, an error or what is returned, but for a new
// token, which its caller is told once.
import { AcceptLinkInput, ChangePasswordInput, ReadLinkInput, SignInInput } from "@gramstock/identity-contract/auth";
import type { LinkView } from "@gramstock/identity-contract/auth";
import type { PasswordHasher } from "@gramstock/identity-contract/passwords";
import { PersonName } from "@gramstock/identity-contract/records";
import type { InvitePurpose, InviteRecord, PersonRecord, SessionRecord } from "@gramstock/identity-contract/records";
import type { IdentityStorage, IdentityTransaction } from "@gramstock/identity-contract/storage";
import { timestampFromMillis, timestampToMillis } from "@gramstock/shared/dates";
import type { TimeZone, Timestamp } from "@gramstock/shared/dates";
import { CredentialId, InviteId, newId, PersonId, SessionId, UserId } from "@gramstock/shared/ids";
import type { Locale, Role } from "@gramstock/shared/request-context";
import { hashToken, newToken } from "@gramstock/shared/tokens";
import { publish } from "./events.ts";
import { issueInvite, unused, use, withdrawWhere } from "./invites.ts";
import { createLimiter } from "./limiter.ts";
import { caseless, currentPeople, freeColour, requireFreeName } from "./people.ts";
import { fail, nextVersion, parseInput } from "./support.ts";

/** A device stays signed in this long after it was last used. */
export const SESSION_DAYS = 90;
const DAY = 86_400_000;

/** A new session: the token is for the browser alone. */
export interface SignedIn {
  readonly token: string;
}

/** Who a session's token stands for, as they are now. */
export interface Session {
  readonly person: PersonId;
  readonly user: UserId;
  readonly role: Role;
  readonly time_zone: TimeZone;
  readonly locale: Locale;
  /** The expiry just moved, so the cookie should too. */
  readonly renewed: boolean;
}

/** Who the host's own jobs act as. */
export interface JobFacts {
  readonly person: PersonId;
  readonly user: UserId | null;
  readonly time_zone: TimeZone;
  readonly locale: Locale;
}

export interface ServerLink {
  readonly token: string;
  readonly purpose: InvitePurpose;
  readonly name: string;
}

export interface AccountOperations {
  signIn(input: unknown): Promise<SignedIn>;
  /** Null if the token is no session's, or it expired, or its person was removed. `touch: false` doesn't count as use. */
  session(token: string, options?: { readonly touch: boolean }): Promise<Session | null>;
  signOut(token: string): Promise<void>;
  /** Needs the current password, and signs out every other device. */
  changePassword(token: string, input: unknown): Promise<void>;
  readLink(input: unknown): Promise<LinkView>;
  acceptLink(input: unknown): Promise<SignedIn>;
  /** The command on the server: a link for the current person with this name, or for the longest-standing organiser. */
  serverLink(name: string | null): Promise<ServerLink>;
  /** The organiser longest in the household; null if the household isn't set up or has none. */
  jobFacts(): Promise<JobFacts | null>;
}

export interface AccountDeps {
  readonly storage: IdentityStorage;
  readonly passwords: PasswordHasher;
  readonly now: () => Timestamp;
  readonly sleep: (milliseconds: number) => Promise<void>;
}

function later(at: Timestamp, days: number): Timestamp {
  return timestampFromMillis(timestampToMillis(at) + days * DAY);
}

export function accountOperations({ storage, passwords, now, sleep }: AccountDeps): AccountOperations {
  const attempt = createLimiter(sleep, () => timestampToMillis(now()));
  /** Checked when nobody has the name, so that it takes about as long as when someone does. */
  let nobody: Promise<string> | null = null;
  const nobodysHash = () => (nobody ??= passwords.hash(newToken()));

  /** The current person with a login who signs in with this name, and their credential. */
  async function loginOf(tx: IdentityTransaction, name: string) {
    const person = (await currentPeople(tx)).find((row) => row.user_id !== null && caseless(row.display_name) === caseless(name));
    const credential = person?.user_id == null ? null : await tx.getCredential(person.user_id);
    return person === undefined || credential === null ? null : { person, credential };
  }

  /** The session a token's hash names, and its person, if it still counts. */
  async function liveSession(tx: IdentityTransaction, hash: string, at: Timestamp): Promise<{ session: SessionRecord; person: PersonRecord } | null> {
    const session = await tx.getSessionByToken(hash);
    if (session === null || timestampToMillis(session.expires_at) <= timestampToMillis(at)) {
      return null;
    }
    const person = (await currentPeople(tx)).find((row) => row.user_id === session.user_id);
    return person === undefined ? null : { session, person };
  }

  async function insertSession(tx: IdentityTransaction, user_id: UserId, token_hash: string, stamp: Timestamp): Promise<void> {
    await tx.insertSession({ id: newId(SessionId), user_id, token_hash, last_used_at: stamp, expires_at: later(stamp, SESSION_DAYS), created_at: stamp, updated_at: stamp });
  }

  async function newSession(user_id: UserId): Promise<{ token: string; hash: string; user_id: UserId }> {
    const token = newToken();
    return { token, hash: await hashToken(token), user_id };
  }

  /** The link a token names, if it can still be used, and the person it is for. */
  async function linkOf(tx: IdentityTransaction, hash: string, at: Timestamp): Promise<{ invite: InviteRecord; person: PersonRecord | null }> {
    const invite = await tx.getInviteByToken(hash);
    if (invite === null || !unused(invite, at)) {
      return fail({ code: "link_invalid" });
    }
    const person = invite.for_person_id === null ? null : await tx.getPerson(invite.for_person_id);
    const stale = invite.for_person_id !== null && (person === null || person.archived_at !== null || (invite.purpose === "join") !== (person.user_id === null));
    return stale ? fail({ code: "link_invalid" }) : { invite, person };
  }

  return {
    async signIn(raw) {
      const input = parseInput(SignInInput, raw);
      const parsed = PersonName.safeParse(input.username);
      const name = parsed.success ? parsed.data : "";
      const found = await attempt(caseless(name), async () => {
        const login = await storage.transaction((tx) => loginOf(tx, name));
        const right = await passwords.verify(input.password, login?.credential.password_hash ?? (await nobodysHash()));
        return right && login !== null ? login : null;
      });
      if (found === null) {
        return fail({ code: "wrong_credentials" });
      }
      const session = await newSession(found.credential.user_id);
      await storage.transaction(async (tx) => {
        // Removed, or the password changed, while it was being checked.
        if ((await loginOf(tx, name))?.credential.password_hash !== found.credential.password_hash) {
          fail({ code: "wrong_credentials" });
        }
        await insertSession(tx, session.user_id, session.hash, now());
      });
      return { token: session.token };
    },

    async session(token, options = { touch: true }) {
      const hash = await hashToken(token);
      return storage.transaction(async (tx) => {
        const stamp = now();
        const found = await liveSession(tx, hash, stamp);
        const household = await tx.getHousehold();
        const user = found === null ? null : await tx.getUser(found.session.user_id);
        if (found === null || household === null || user === null) {
          return null;
        }
        const { session, person } = found;
        const renewed = options.touch && timestampToMillis(stamp) - timestampToMillis(session.last_used_at) >= DAY;
        if (renewed) {
          await tx.updateSession({ ...session, last_used_at: stamp, expires_at: later(stamp, SESSION_DAYS), updated_at: nextVersion(stamp, session.updated_at) });
        }
        return { person: person.id, user: user.id, role: person.role, time_zone: household.time_zone, locale: user.locale, renewed };
      });
    },

    async signOut(token) {
      const hash = await hashToken(token);
      await storage.transaction(async (tx) => {
        const session = await tx.getSessionByToken(hash);
        if (session !== null) {
          await tx.deleteSession(session.id);
        }
      });
    },

    async changePassword(token, raw) {
      const hash = await hashToken(token);
      const found = await storage.transaction(async (tx) => {
        const live = await liveSession(tx, hash, now());
        const credential = live === null ? null : await tx.getCredential(live.session.user_id);
        return live === null || credential === null ? null : { ...live, credential };
      });
      if (found === null) {
        return fail({ code: "not_signed_in" });
      }
      const input = parseInput(ChangePasswordInput, raw);
      const right = await attempt(caseless(found.person.display_name), async () => ((await passwords.verify(input.current_password, found.credential.password_hash)) ? true : null));
      if (right === null) {
        fail({ code: "wrong_credentials" });
      }
      const password_hash = await passwords.hash(input.new_password);
      await storage.transaction(async (tx) => {
        const stamp = now();
        const live = await liveSession(tx, hash, stamp);
        const credential = live === null ? null : await tx.getCredential(live.session.user_id);
        if (live === null || credential === null || credential.password_hash !== found.credential.password_hash) {
          return fail({ code: "not_signed_in" });
        }
        await tx.updateCredential({ ...credential, password_hash, updated_at: nextVersion(stamp, credential.updated_at) });
        await tx.deleteSessionsOfUser(live.session.user_id, live.session.id);
        // A link for a new password, made before this one was chosen, would undo it.
        await withdrawWhere(tx, stamp, (invite) => invite.for_person_id === live.person.id);
      });
    },

    async readLink(raw) {
      const hash = await hashToken(parseInput(ReadLinkInput, raw).token);
      return storage.transaction(async (tx) => {
        const { invite, person } = await linkOf(tx, hash, now());
        const household = (await tx.getHousehold()) ?? fail({ code: "household_not_found" });
        const inviter = invite.invited_by === null ? null : await tx.getPerson(invite.invited_by);
        return { purpose: invite.purpose, household_name: household.name, invited_by_name: inviter?.display_name ?? null, name: person?.display_name ?? null };
      });
    },

    async acceptLink(raw) {
      const input = parseInput(AcceptLinkInput, raw);
      const tokenHash = await hashToken(input.token);
      /** What the link and the typed name ask for, refused if either can't be used now. */
      const check = async (tx: IdentityTransaction) => {
        const { invite, person } = await linkOf(tx, tokenHash, now());
        if (invite.purpose === "new_password") {
          return { invite, person, name: null };
        }
        const typed = PersonName.safeParse(input.username ?? "");
        const name = typed.success ? typed.data : fail({ code: "invalid_input", field: "username", reason: typed.error.issues[0]?.code ?? "invalid" });
        await requireFreeName(tx, name, person?.id ?? null);
        return { invite, person, name };
      };
      // Before the hash, so that only the holder of a working link can make the host do that work.
      await storage.transaction(check);
      const password_hash = await passwords.hash(input.password);
      const token = newToken();
      const sessionHash = await hashToken(token);
      await storage.transaction(async (tx) => {
        const { invite, person, name } = await check(tx);
        const stamp = now();
        if (invite.purpose === "new_password") {
          const user = person?.user_id ?? fail({ code: "link_invalid" });
          const credential = (await tx.getCredential(user)) ?? fail({ code: "link_invalid" });
          await tx.updateCredential({ ...credential, password_hash, updated_at: nextVersion(stamp, credential.updated_at) });
          await tx.deleteSessionsOfUser(user, null);
          await use(tx, stamp, invite);
          await insertSession(tx, user, sessionHash, stamp);
          return;
        }
        if (name === null) {
          return fail({ code: "link_invalid" });
        }
        const household = (await tx.getHousehold()) ?? fail({ code: "household_not_found" });
        const user_id = newId(UserId);
        await tx.insertUser({ id: user_id, locale: household.locale, created_at: stamp, updated_at: stamp });
        await tx.insertCredential({ id: newId(CredentialId), user_id, password_hash, created_at: stamp, updated_at: stamp });
        if (person === null) {
          const id = newId(PersonId);
          await tx.insertPerson({ id, user_id, display_name: name, colour: await freeColour(tx), role: "member", archived_at: null, created_at: stamp, updated_at: stamp });
          await publish(tx, stamp, { type: "identity.person.created", subject: id, data: {} });
        } else {
          await tx.updatePerson({ ...person, user_id, display_name: name, updated_at: nextVersion(stamp, person.updated_at) });
          await publish(tx, stamp, { type: "identity.person.changed", subject: person.id, data: {} });
        }
        await use(tx, stamp, invite);
        await insertSession(tx, user_id, sessionHash, stamp);
      });
      return { token };
    },

    async serverLink(name) {
      const token = newToken();
      const tokenHash = await hashToken(token);
      return storage.transaction(async (tx) => {
        const people = await currentPeople(tx);
        const wanted = name === null ? people.find((row) => row.role === "owner") : people.find((row) => caseless(row.display_name) === caseless(name.normalize("NFC").trim()));
        if (wanted === undefined) {
          return fail({ code: "invalid_input", field: "name", reason: "person_not_found" });
        }
        const purpose: InvitePurpose = wanted.user_id === null ? "join" : "new_password";
        await issueInvite(tx, now(), { id: newId(InviteId), purpose, for_person_id: wanted.id, invited_by: null, token_hash: tokenHash });
        return { token, purpose, name: wanted.display_name };
      });
    },

    jobFacts() {
      return storage.transaction(async (tx) => {
        const household = await tx.getHousehold();
        const person = (await currentPeople(tx)).find((row) => row.role === "owner");
        if (household === null || person === undefined) {
          return null;
        }
        const user = person.user_id === null ? null : await tx.getUser(person.user_id);
        return { person: person.id, user: person.user_id, time_zone: household.time_zone, locale: user?.locale ?? household.locale };
      });
    },
  };
}
