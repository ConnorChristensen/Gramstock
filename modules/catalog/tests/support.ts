// What the catalog's tests share: a catalog on the in-memory adapter with a clock the test moves by
// hand, request contexts for households, and a way to read the code of a refusal.
import { expect } from "bun:test";
import type { Catalog } from "@gramstock/catalog-contract/api";
import { CatalogFailure } from "@gramstock/catalog-contract/errors";
import type { CatalogError } from "@gramstock/catalog-contract/errors";
import type { FoodView } from "@gramstock/catalog-contract/inputs";
import { createMemoryStorage } from "@gramstock/catalog-memory/memory-storage";
import { timestampFromMillis } from "@gramstock/shared/dates";
import { FoodId, HouseholdId, newId, PersonId, UserId } from "@gramstock/shared/ids";
import { RequestContext } from "@gramstock/shared/request-context";
import { createCatalog } from "../src/catalog.ts";

/** A request context for `household` with the given permissions (both by default). */
export function contextFor(household: HouseholdId, permissions: string[] = ["catalog:read", "catalog:write"]): RequestContext {
  return RequestContext.parse({
    user: newId(UserId),
    person: newId(PersonId),
    household,
    locale: "en-US",
    time_zone: "Europe/London",
    role: "owner",
    permissions,
  });
}

export interface Fixture {
  readonly catalog: Catalog;
  /** The household the tests act in. */
  readonly home: RequestContext;
  /** Another household on the same storage. */
  readonly other: RequestContext;
  /** Moves the clock forward. It never moves by itself, so two calls without `advance` share a millisecond. */
  readonly advance: (ms: number) => void;
}

export function newFixture(): Fixture {
  let millis = Date.parse("2026-03-01T10:00:00.000Z");
  const catalog = createCatalog({ storage: createMemoryStorage(), now: () => timestampFromMillis(millis) });
  return {
    catalog,
    home: contextFor(newId(HouseholdId)),
    other: contextFor(newId(HouseholdId)),
    advance: (ms) => {
      millis += ms;
    },
  };
}

/** Creates a gram-measured category and returns its ID. */
export async function makeCategory(fixture: Fixture, name: string, parents: FoodId[] = []): Promise<FoodId> {
  const id = newId(FoodId);
  await fixture.catalog.createFood(fixture.home, {
    kind: "category",
    id,
    name,
    measure: "g",
    parents: parents.map((parent) => ({ kind: "existing", id: parent })),
  });
  return id;
}

/** Creates a gram-measured product and returns its ID. */
export async function makeProduct(fixture: Fixture, name: string, parents: FoodId[] = []): Promise<FoodId> {
  const id = newId(FoodId);
  await fixture.catalog.createFood(fixture.home, {
    kind: "product",
    id,
    name,
    measure: "g",
    parents: parents.map((parent) => ({ kind: "existing", id: parent })),
  });
  return id;
}

/** The IDs of foods, in the order given. */
export function idsOf(views: readonly FoodView[]): FoodId[] {
  return views.map((view) => view.food.id);
}

/** The names of foods, in the order given. */
export function namesOf(views: readonly FoodView[]): string[] {
  return views.map((view) => view.food.name);
}

/** Runs `work` and returns the catalog's refusal, or fails the test if nothing was refused. */
export async function refusal(work: () => Promise<unknown>): Promise<CatalogError> {
  try {
    await work();
  } catch (error) {
    if (error instanceof CatalogFailure) {
      return error.error;
    }
    throw error;
  }
  return expect.unreachable("the call was not refused");
}
