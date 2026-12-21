// What stock's tests share: stock on the in-memory adapter and a fake catalog, with a clock the test
// moves by hand, request contexts for two households, and helpers to make foods and read refusals.
import { expect } from "bun:test";
import { PackageAmount } from "@gramstock/stock-contract/records";
import type { Stock } from "@gramstock/stock-contract/api";
import type { DateType } from "@gramstock/stock-contract/records";
import { StockFailure } from "@gramstock/stock-contract/errors";
import type { StockError } from "@gramstock/stock-contract/errors";
import type { AvailableView, SetFoodShelfLifeInput } from "@gramstock/stock-contract/inputs";
import type { StockStorage } from "@gramstock/stock-contract/storage";
import { createMemoryStorage } from "@gramstock/stock-memory/memory-storage";
import { LocalDate, timestampFromMillis } from "@gramstock/shared/dates";
import { HouseholdId, newId, PersonId, UserId } from "@gramstock/shared/ids";
import type { FoodId, PackageId } from "@gramstock/shared/ids";
import { RequestContext } from "@gramstock/shared/request-context";
import { createStock } from "../src/stock.ts";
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
  readonly stock: Stock;
  /** The storage under stock, for tests that set up what only cooking will (deductions) make happen later. */
  readonly storage: StockStorage;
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
  const storage = createMemoryStorage();
  const stock = createStock({ storage, catalog, now: () => timestampFromMillis(millis) });
  return {
    stock,
    storage,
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

/** What a test can say about a new product: the catalog's fields, and its date type (best before unless told otherwise; null leaves it unset). */
export type NewProduct = ProductSpec & { readonly dateType?: DateType | null };

/** Makes a product in the home household and returns its ID. A package can't be added to a food with no date type (C1), so the product gets one. */
export async function makeProduct(fixture: Fixture, name: string, spec: NewProduct = {}): Promise<FoodId> {
  const { dateType = "best_before", ...catalogSpec } = spec;
  const id = fixture.catalog.addProduct(fixture.home, name, catalogSpec);
  if (dateType !== null) {
    await setShelfLife(fixture, id, { date_type: dateType });
  }
  return id;
}

/** Makes a product in the other household, with a date type so packages can be added to it. */
export async function makeOtherProduct(fixture: Fixture, name: string, spec: ProductSpec = {}): Promise<FoodId> {
  const id = fixture.catalog.addProduct(fixture.other, name, spec);
  await fixture.stock.setFoodShelfLife(fixture.other, { food_id: id, expected_updated_at: null, date_type: "best_before" });
  return id;
}

/** Makes a category in the home household and returns its ID. */
export function makeCategory(fixture: Fixture, name: string, parents: FoodId[] = []): FoodId {
  return fixture.catalog.addCategory(fixture.home, name, { parents });
}

/** Changes a food's own shelf-life settings: the fields given replace what the food had, the rest stay. */
export async function setShelfLife(fixture: Fixture, food: FoodId, settings: Partial<Omit<SetFoodShelfLifeInput, "food_id" | "expected_updated_at">>): Promise<void> {
  const had = await fixture.stock.getFoodShelfLife(fixture.home, { food_id: food });
  await fixture.stock.setFoodShelfLife(fixture.home, {
    food_id: food,
    expected_updated_at: had?.updated_at ?? null,
    date_type: had?.date_type ?? null,
    sealed_days: had?.sealed_days ?? null,
    opened_days: had?.opened_days ?? null,
    frozen_days: had?.frozen_days ?? null,
    thawed_days: had?.thawed_days ?? null,
    usually_frozen: had?.usually_frozen ?? null,
    ...settings,
  });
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

/**
 * Sets how much is left on a package, in g or ml. Deductions from cooking (D7) will do this; they are not
 * built yet, so a test that needs "700 ml used" sets the result directly.
 */
export async function setRemaining(fixture: Fixture, id: PackageId, amount: number): Promise<void> {
  await fixture.storage.transaction(async (tx) => {
    const row = await tx.getPackage(fixture.home.household, id);
    if (row === null) {
      throw new Error("no such package");
    }
    await tx.updatePackage({ ...row, remaining: PackageAmount.parse(Math.round(amount * 1000)) });
  });
}

/** The amount (whole thousandths) of a view that is stocked; fails the test for "not stocked". */
export function amountOf(view: AvailableView): number {
  if (view.status !== "stocked") {
    throw new Error("the food is not stocked");
  }
  return view.amount;
}

/** The number of packages counted in a view that is stocked; fails the test for "not stocked". */
export function packagesOf(view: AvailableView): number {
  if (view.status !== "stocked") {
    throw new Error("the food is not stocked");
  }
  return view.packages;
}
