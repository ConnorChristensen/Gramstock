// The request context (ERD section 12): who is acting, for which household, in which language, with
// which rights. Every module handler receives one and filters by its household and checks its role and
// permissions itself. In one process the host builds it after checking the login; across processes it
// travels in a signed token and is validated with this same schema.
// Only requests made for a person exist so far; the host-issued context a module uses for its own jobs
// (the day-end snapshot) comes with the multi-process work.
import { z } from "zod";
import { TimeZone } from "./dates.ts";
import { HouseholdId, PersonId, UserId } from "./ids.ts";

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
  user: UserId,
  person: PersonId,
  household: HouseholdId,
  locale: Locale,
  /** The household's time zone: what day it is for the household (expiry, planner days), built with `localDateOf`. */
  time_zone: TimeZone,
  role: Role,
  permissions: z.array(Permission).readonly(),
});
export type RequestContext = z.infer<typeof RequestContext>;

/** True if the context grants `permission`. */
export function hasPermission(context: RequestContext, permission: Permission): boolean {
  return context.permissions.includes(permission);
}
