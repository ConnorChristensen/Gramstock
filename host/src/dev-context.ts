// Development mode (decisions/architecture.md), for tests only: every request is made by one fixed person, with no
// sign-in, and every module still receives a `RequestContext` (ERD section 12). The IDs are fixed UUIDv7s made up for
// development. The person is a row of identity's, made at the first start; their role and the household's time zone
// are read from there for each request.
import { PersonId, UserId } from "@gramstock/shared/ids";
import { RequestContext } from "@gramstock/shared/request-context";
import type { Locale } from "@gramstock/shared/request-context";
import type { ContextFacts } from "@gramstock/identity/identity";

/** Read and write of every module the host mounts: what a person of the household may. */
export const PERMISSIONS = ["identity:read", "identity:write", "catalog:read", "catalog:write", "stock:read", "stock:write", "recipes:read", "recipes:write", "nutrition:read", "nutrition:write", "planner:read", "planner:write", "shopping:read", "shopping:write", "ai:read", "ai:write"];

export const DEV_PERSON = PersonId.parse("01900000-0000-7000-8000-000000000002");
export const DEV_USER = UserId.parse("01900000-0000-7000-8000-000000000003");

export function devContext(locale: Locale, facts: ContextFacts): RequestContext {
  return RequestContext.parse({
    user: DEV_USER,
    person: DEV_PERSON,
    locale,
    time_zone: facts.time_zone,
    role: facts.role,
    permissions: PERMISSIONS,
  });
}
