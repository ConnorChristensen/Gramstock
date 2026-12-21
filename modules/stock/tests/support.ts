// What stock's tests share: stock on the in-memory adapter and a fake catalog, with a clock the test
// moves by hand, request contexts for two households, and helpers to make foods and read refusals.
import { expect } from "bun:test";
import { StockFailure } from "@gramstock/stock-contract/errors";
import type { StockError } from "@gramstock/stock-contract/errors";
import type { SetFoodShelfLifeInput } from "@gramstock/stock-contract/inputs";
import { createMemoryStorage } from "@gramstock/stock-memory/memory-storage";
import { LocalDate, timestampFromMillis } from "@gramstock/shared/dates";
import { HouseholdId, newId, PersonId, UserId } from "@gramstock/shared/ids";
import type { FoodId } from "@gramstock/shared/ids";
import { RequestContext } from "@gramstock/shared/request-context";
import { createStock } from "../src/stock.ts";
import type { StockSoFar } from "../src/stock.ts";
import { FakeCatalog } from "./fake-catalog.ts";
import type { ProductSpec } from "./fake-catalog.ts";

const ALL = ["catalog:read", "catalog:write", "stock:read", "stock:write"];

/** A request context for `household` with the given permissions (all four by default) and time zone. */
export function contextFor(household: HouseholdId, permissions: string[] = ALL, timeZone = "Europe/London"): RequestContext {
  return RequestContext.parse({
    user: newId(UserId),
    person: newId(PersonId),
    household,
    locale: "en-GB",
    time_zone: timeZone,
    role: "owner",
    permissions,
  });
}

export interface Fixture {
  readonly stock: StockSoFar;
  readonly catalog: FakeCatalog;
  /** The household the tests act in. The clock starts at 2026-03-01 10:00 UTC, which is the same day in London. */
  readonly home: RequestContext;
  /** Another household on the same storage and catalog. */
  readonly other: RequestContext;
  /** Moves the clock forward. It never moves by itself, so two calls without `advance` share a millisecond. */
  readonly advance: (ms: number) => void;
}

export const HOUR = 3_600_000;
export const DAY = 24 * HOUR;

export function newFixture(): Fixture {
  let millis = Date.parse("2026-03-01T10:00:00.000Z");
  const catalog = new FakeCatalog();
  const stock = createStock({ storage: createMemoryStorage(), catalog, now: () => timestampFromMillis(millis) });
  return {
    stock,
    catalog,
    home: contextFor(newId(HouseholdId)),
    other: contextFor(newId(HouseholdId)),
    advance: (ms) => {
      millis += ms;
    },
  };
}

export function day(iso: string): LocalDate {
  return LocalDate.parse(iso);
}

/** Makes a product in the home household and returns its ID. */
export function makeProduct(fixture: Fixture, name: string, spec: ProductSpec = {}): FoodId {
  return fixture.catalog.addProduct(fixture.home, name, spec);
}

/** Makes a category in the home household and returns its ID. */
export function makeCategory(fixture: Fixture, name: string, parents: FoodId[] = []): FoodId {
  return fixture.catalog.addCategory(fixture.home, name, { parents });
}

/** Sets a food's own shelf-life settings (the food has none yet). */
export async function setShelfLife(fixture: Fixture, food: FoodId, settings: Partial<Omit<SetFoodShelfLifeInput, "food_id" | "expected_updated_at">>): Promise<void> {
  await fixture.stock.setFoodShelfLife(fixture.home, { food_id: food, expected_updated_at: null, ...settings });
}

/** Runs `work` and returns stock's refusal, or fails the test if nothing was refused. */
export async function refusal(work: () => Promise<unknown>): Promise<StockError> {
  try {
    await work();
  } catch (error) {
    if (error instanceof StockFailure) {
      return error.error;
    }
    throw error;
  }
  return expect.unreachable("the call was not refused");
}
