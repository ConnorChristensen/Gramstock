// The request context (ERD section 12): who is acting, in which language and time zone,
// with which rights. Every module handler receives one and checks its role and permissions itself. In one process the host builds it after checking the login; across processes it
// travels in a signed token and is validated with this same schema.
// The host's own jobs (the day-end snapshot) have no session and act as an organiser; the token a module uses
// for its own jobs across processes comes with the multi-process work.
import { z } from "zod";
import { TimeZone } from "./dates.ts";
import { PersonId, UserId } from "./ids.ts";

/** What a person may do in a household: owners invite and remove members (A). */
export const Role = z.enum(["owner", "member"]);
export type Role = z.infer<typeof Role>;

/** The modules (ERD section 4). A new module is added here, so every exhaustive `switch` on it breaks until handled. */
export const ModuleName = z.enum(["identity", "catalog", "stock", "recipes", "nutrition", "planner", "shopping", "ai"]);
export type ModuleName = z.infer<typeof ModuleName>;

/** A permission, such as `stock:read` or `planner:write`. Write does not imply read: grant each. */
export const Permission = z.templateLiteral([ModuleName, ":", z.enum(["read", "write"])]);
export type Permission = z.infer<typeof Permission>;

function isValidLocale(tag: string): boolean {
  try {
    return Intl.getCanonicalLocales(tag).length === 1;
  } catch {
    return false;
  }
}

/** A BCP 47 language tag such as `nl-NL`: the person's language and formats (L1–L3). */
export const Locale = z.string().refine(isValidLocale, "invalid_locale").brand<"Locale">();
export type Locale = z.infer<typeof Locale>;

export const RequestContext = z.object({
  /** Null for someone without a login (the host's own jobs, before any account) and for the scanner app (D17). */
  user: UserId.nullable(),
  /** Null for the scanner app alone: its scans are recorded without a person. */
  person: PersonId.nullable(),
  locale: Locale,
  /** The household's time zone: what day it is for the household (expiry, planner days), built with `localDateOf`. */
  time_zone: TimeZone,
  role: Role,
  permissions: z.array(Permission).readonly(),
});
export type RequestContext = z.infer<typeof RequestContext>;

/**
 * The person asking, for an operation that is about them. Only the scanner app has none, and its permissions don't
 * reach such an operation, so a context without one here is a bug.
 */
export function personOf(context: RequestContext): PersonId {
  if (context.person === null) {
    throw new Error("this request has no person");
  }
  return context.person;
}

/** True if the context grants `permission`. */
export function hasPermission(context: RequestContext, permission: Permission): boolean {
  return context.permissions.includes(permission);
}
