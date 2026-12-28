// What stock's tests share: stock on the in-memory adapter and a fake catalog, with a clock the test
// moves by hand, a request context, and helpers to make foods and read refusals.
import { expect } from "bun:test";
import { PackageAmount } from "@gramstock/stock-contract/records";
import type { DateType } from "@gramstock/stock-contract/records";
import { StockFailure } from "@gramstock/stock-contract/errors";
import type { StockError } from "@gramstock/stock-contract/errors";
import type { AvailableView } from "@gramstock/stock-contract/inputs";
import type { StockStorage } from "@gramstock/stock-contract/storage";
import { createMemoryStorage } from "@gramstock/stock-memory/memory-storage";
import { LocalDate, timestampFromMillis } from "@gramstock/shared/dates";
import { newId, PersonId, UserId } from "@gramstock/shared/ids";
import type { FoodId, PackageId } from "@gramstock/shared/ids";
import { RequestContext } from "@gramstock/shared/request-context";
import { createStock } from "../src/stock.ts";
import type { StockModule } from "../src/stock.ts";
import { FakeCatalog } from "./fake-catalog.ts";
import type { ProductSpec } from "./fake-catalog.ts";

const ALL = ["catalog:read", "catalog:write", "stock:read", "stock:write"];

/** A request context with the given permissions (all four by default) and time zone. */
export function contextFor(permissions: string[] = ALL, timeZone = "Europe/London", locale = "en-GB"): RequestContext {
  return RequestContext.parse({
    user: newId(UserId),
    person: newId(PersonId),
    locale,
    time_zone: timeZone,
    role: "owner",
    permissions,
  });
}

export interface Fixture {
  readonly stock: StockModule;
  /** The storage under stock, for tests that set up what only cooking will (deductions) make happen later. */
  readonly storage: StockStorage;
  readonly catalog: FakeCatalog;
  /** The context the tests act with. The clock starts at 2026-03-01 10:00 UTC, which is the same day in London. */
  readonly home: RequestContext;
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
    home: contextFor(),
    advance: (ms) => {
      millis += ms;
    },
  };
}

export function day(iso: string): LocalDate {
  return LocalDate.parse(iso);
}

/** What a test can say about a new product: the catalog's fields, and its date type (best before unless told otherwise). */
export type NewProduct = ProductSpec & { readonly dateType?: DateType };

/** Makes a product in the home household and returns its ID. */
export async function makeProduct(fixture: Fixture, name: string, spec: NewProduct = {}): Promise<FoodId> {
  const { dateType = "best_before", ...catalogSpec } = spec;
  const id = fixture.catalog.addProduct(fixture.home, name, catalogSpec);
  if (dateType !== "best_before") {
    await setShelfLife(fixture, id, { date_type: dateType });
  }
  return id;
}

/** Makes a category in the home household and returns its ID. */
export function makeCategory(fixture: Fixture, name: string, parents: FoodId[] = []): FoodId {
  return fixture.catalog.addCategory(fixture.home, name, { parents });
}

/** How a product keeps, as tests say it: lengths in days. */
export interface Keeps {
  readonly date_type?: DateType;
  readonly sealed_days?: number | null;
  readonly opened_days?: number | null;
  readonly frozen_days?: number | null;
  readonly thawed_days?: number | null;
  readonly usually_frozen?: boolean;
}

/** Changes how a product keeps: the fields given replace what it had. With no length it is asked for the date each time. */
export async function setShelfLife(fixture: Fixture, food: FoodId, changes: Keeps): Promise<void> {
  const had = await fixture.stock.effectiveShelfLife(fixture.home, { food_id: food });
  const row = had.shelf_life;
  const values = {
    date_type: had.date_type,
    sealed_days: row?.sealed_days ?? null,
    opened_days: row?.opened_days ?? null,
    frozen_days: row?.frozen_days ?? null,
    thawed_days: row?.thawed_days ?? null,
    usually_frozen: row?.usually_frozen ?? false,
    ...changes,
  };
  const length = (days: number | null) => (days === null ? null : { amount: days, unit: "day" as const });
  const [sealed, opened, frozen, thawed] = [values.sealed_days, values.opened_days, values.frozen_days, values.thawed_days].map(length);
  const asks = values.date_type !== "none" && [sealed, opened, frozen, thawed].every((typed) => typed === null);
  await fixture.stock.setFoodShelfLife(fixture.home, {
    food_id: food,
    expected_updated_at: had.updated_at,
    pick: asks
      ? { kind: "ask", date_type: values.date_type === "use_by" ? "use_by" : "best_before" }
      : { kind: "own", values: { date_type: values.date_type, sealed, opened, frozen, thawed, usually_frozen: values.usually_frozen } },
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
 * Sets how much is left on a package, in g or ml, for a test that needs "700 ml used" without being about
 * cooking.
 */
export async function setRemaining(fixture: Fixture, id: PackageId, amount: number): Promise<void> {
  await fixture.storage.transaction(async (tx) => {
    const row = await tx.getPackage(id);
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
