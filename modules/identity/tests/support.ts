// A fixture for the identity tests: the module on memory storage, a clock moved by hand, a household already set
// up, and the request contexts of its organiser and of a member.
import { expect } from "bun:test";
import { IdentityFailure } from "@gramstock/identity-contract/errors";
import type { IdentityError } from "@gramstock/identity-contract/errors";
import { createMemoryStorage } from "@gramstock/identity-memory/memory-storage";
import { timestampFromMillis } from "@gramstock/shared/dates";
import { newId, PersonId, UserId } from "@gramstock/shared/ids";
import { RequestContext } from "@gramstock/shared/request-context";
import type { PasswordHasher } from "@gramstock/identity-contract/passwords";
import { createIdentity } from "../src/identity.ts";

export const ORGANISER = PersonId.parse("01900000-0000-7000-8000-000000000002");

export function contextFor(person: PersonId, role: "owner" | "member" = "owner", permissions = ["identity:read", "identity:write"]): RequestContext {
  return RequestContext.parse({ user: newId(UserId), person, locale: "en-GB", time_zone: "Europe/London", role, permissions });
}

export const SET_UP = {
  household: { name: "Test House", time_zone: "Europe/London", locale: "en-GB", country: "GB" },
  person: { id: ORGANISER, display_name: "Test Organiser" },
};

/** Stands in for Argon2id, which the host supplies. */
export const fakePasswords: PasswordHasher = {
  hash: (password) => Promise.resolve(`hashed:${password}`),
  verify: (password, hash) => Promise.resolve(hash === `hashed:${password}`),
};

export async function newFixture() {
  let millis = Date.parse("2026-01-01T10:00:00.000Z");
  const waits: number[] = [];
  const identity = createIdentity({
    storage: createMemoryStorage(),
    passwords: fakePasswords,
    now: () => timestampFromMillis(millis),
    sleep: (milliseconds) => {
      waits.push(milliseconds);
      return Promise.resolve();
    },
  });
  await identity.setUp(SET_UP);
  const home = contextFor(ORGANISER);
  return {
    identity,
    home,
    /** The waits guessing was slowed by. */
    waits,
    advance: (ms: number) => {
      millis += ms;
    },
    /** Adds someone without a login. */
    add: (name: string) => identity.addPerson(home, { id: newId(PersonId), display_name: name }),
  };
}

export async function refusal(work: () => Promise<unknown>): Promise<IdentityError> {
  try {
    await work();
  } catch (error) {
    if (error instanceof IdentityFailure) {
      return error.error;
    }
    throw error;
  }
  return expect.unreachable("the call was not refused");
}
