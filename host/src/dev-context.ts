// Development mode (decisions/architecture.md): until sign-in exists, every request is made by one fixed
// person, and every module still receives a `RequestContext` (ERD section 12), so nothing changes in the
// modules when sign-in replaces this file. The IDs are fixed UUIDv7s made up for development, so a
// database made today still belongs to the same person tomorrow.
import { PersonId, UserId } from "@gramstock/shared/ids";
import { RequestContext } from "@gramstock/shared/request-context";
import type { Locale } from "@gramstock/shared/request-context";
import type { TimeZone } from "@gramstock/shared/dates";

/** Every module the host mounts: the permissions of the development person are read and write of each. */
const PERMISSIONS = ["catalog:read", "catalog:write", "stock:read", "stock:write", "recipes:read", "recipes:write"];

export const DEV_PERSON = PersonId.parse("01900000-0000-7000-8000-000000000002");
export const DEV_USER = UserId.parse("01900000-0000-7000-8000-000000000003");

export function devContext(locale: Locale, timeZone: TimeZone): RequestContext {
  return RequestContext.parse({
    user: DEV_USER,
    person: DEV_PERSON,
    locale,
    time_zone: timeZone,
    role: "owner",
    permissions: PERMISSIONS,
  });
}
