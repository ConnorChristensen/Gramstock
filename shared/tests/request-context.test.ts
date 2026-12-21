// Tests of the request context schema: a valid context is accepted, anything missing or malformed is refused,
// and permissions are explicit (write does not imply read).
import { expect, test } from "bun:test";
import { HouseholdId, newId, PersonId, UserId } from "../src/ids.ts";
import { hasPermission, Locale, RequestContext } from "../src/request-context.ts";

function validContext(): Record<string, unknown> {
  return {
    user: newId(UserId),
    person: newId(PersonId),
    household: newId(HouseholdId),
    locale: "nl-NL",
    time_zone: "Europe/Amsterdam",
    role: "owner",
    permissions: ["catalog:read", "catalog:write", "stock:read"],
  };
}

test("a complete context is accepted", () => {
  expect(RequestContext.safeParse(validContext()).success).toBe(true);
});

test("a context missing any field is refused", () => {
  for (const field of ["user", "person", "household", "locale", "time_zone", "role", "permissions"]) {
    const without = Object.fromEntries(Object.entries(validContext()).filter(([key]) => key !== field));
    expect(RequestContext.safeParse(without).success).toBe(false);
  }
});

test("IDs of the wrong kind of value are refused", () => {
  expect(RequestContext.safeParse({ ...validContext(), household: "not-an-id" }).success).toBe(false);
});

test("an unknown role is refused", () => {
  expect(RequestContext.safeParse({ ...validContext(), role: "admin" }).success).toBe(false);
});

test("a permission must name a module and read or write", () => {
  for (const permission of ["stock", "stock:delete", "pantry:read", "stock:read:all", "Stock:read", ""]) {
    expect(RequestContext.safeParse({ ...validContext(), permissions: [permission] }).success).toBe(false);
  }
  expect(RequestContext.safeParse({ ...validContext(), permissions: [] }).success).toBe(true);
});

test("a locale must be a valid language tag", () => {
  expect(Locale.safeParse("nl-NL").success).toBe(true);
  expect(Locale.safeParse("en").success).toBe(true);
  expect(Locale.safeParse("zh-Hant-TW").success).toBe(true);
  expect(Locale.safeParse("not a locale").success).toBe(false);
  expect(Locale.safeParse("").success).toBe(false);
});

test("permissions are explicit: write does not imply read", () => {
  const context = RequestContext.parse({ ...validContext(), permissions: ["planner:write"] });
  expect(hasPermission(context, "planner:write")).toBe(true);
  expect(hasPermission(context, "planner:read")).toBe(false);
  expect(hasPermission(context, "stock:read")).toBe(false);
});

test("a time zone must be a real IANA name", () => {
  expect(RequestContext.safeParse({ ...validContext(), time_zone: "Mars/Olympus" }).success).toBe(false);
  expect(RequestContext.safeParse({ ...validContext(), time_zone: "" }).success).toBe(false);
});
