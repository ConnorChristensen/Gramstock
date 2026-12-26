// What the nutrition tests share: the module on the in-memory adapter with fakes of the modules it asks, a clock moved
// by hand, a request context, and a way to read the code of a refusal.
import { expect } from "bun:test";
import { FoodRecord, ProductRecord } from "@gramstock/catalog-contract/records";
import { HouseholdRecord, PersonRecord } from "@gramstock/identity-contract/records";
import { NutritionFailure } from "@gramstock/nutrition-contract/errors";
import type { NutritionError } from "@gramstock/nutrition-contract/errors";
import type { CatalogForNutrition, IdentityForNutrition, StockForNutrition } from "@gramstock/nutrition-contract/ports";
import type { NutritionStorage } from "@gramstock/nutrition-contract/storage";
import { createMemoryStorage } from "@gramstock/nutrition-memory/memory-storage";
import { Density } from "@gramstock/shared/amounts/density";
import { timestampFromMillis } from "@gramstock/shared/dates";
import { FoodId, HouseholdId, newId, PersonId, UserId } from "@gramstock/shared/ids";
import { RequestContext } from "@gramstock/shared/request-context";
import { createNutrition } from "../src/nutrition.ts";
import type { NutritionModule } from "../src/nutrition.ts";

export function contextFor(overrides: Partial<{ permissions: string[]; time_zone: string; person: PersonId }> = {}): RequestContext {
  return RequestContext.parse({ user: newId(UserId), person: newId(PersonId), locale: "en-GB", time_zone: "Europe/London", role: "member", permissions: ["nutrition:read", "nutrition:write"], ...overrides });
}

const STAMP = "2026-01-01T00:00:00.000Z";

/** The people, the household and the foods nutrition is told about. */
export class World {
  readonly people: PersonRecord[] = [];
  country = "GB";
  private readonly foods = new Map<FoodId, { food: FoodRecord; prepared: boolean }>();

  person(name: string): PersonId {
    const id = newId(PersonId);
    this.people.push(PersonRecord.parse({ id, user_id: null, display_name: name, colour: "blue", role: "member", archived_at: null, created_at: STAMP, updated_at: STAMP }));
    return id;
  }

  food(name: string, options: { kind?: "product" | "category"; measure?: "g" | "ml"; prepared?: boolean } = {}): FoodId {
    const id = newId(FoodId);
    const food = FoodRecord.parse({ id, kind: options.kind ?? "product", name, measure: options.measure ?? "g", archived_at: null, created_at: STAMP, updated_at: STAMP });
    this.foods.set(id, { food, prepared: options.prepared ?? false });
    return id;
  }

  readonly identity: IdentityForNutrition = {
    listPeople: () => Promise.resolve(this.people.filter((row) => row.archived_at === null)),
    getHousehold: () =>
      Promise.resolve(HouseholdRecord.parse({ id: newId(HouseholdId), name: "Test Home", time_zone: "Europe/London", locale: "en-GB", country: this.country, created_at: STAMP, updated_at: STAMP })),
  };

  readonly archived = new Set<FoodId>();
  /** What is directly inside each category. */
  readonly members = new Map<FoodId, FoodId[]>();
  readonly stocked = new Set<FoodId>();
  /** In thousandths of a g/ml: a food's own, or categories that disagree. */
  readonly density = new Map<FoodId, number | "conflict">();
  readonly inherited = new Map<FoodId, { density: number; from: FoodId }>();

  put(category: FoodId, ...foods: FoodId[]): void {
    this.members.set(category, [...(this.members.get(category) ?? []), ...foods]);
  }

  private inside(category: FoodId): Set<FoodId> {
    return new Set((this.members.get(category) ?? []).flatMap((id) => [id, ...this.inside(id)]));
  }

  readonly stock: StockForNutrition = {
    inStockProducts: (_context, input) => Promise.resolve(input.among.map((id) => FoodId.parse(id)).filter((id) => this.stocked.has(id))),
  };

  readonly catalog: CatalogForNutrition = {
    listFoods: (context) => this.catalog.getFoods(context, { ids: [...this.foods.keys()].filter((id) => !this.archived.has(id)) }),
    descendants: async (context, input) => {
      const views = await this.catalog.getFoods(context, { ids: [...this.inside(FoodId.parse(input.id))] });
      return views.map((view) => (this.archived.has(view.food.id) ? { ...view, food: { ...view.food, archived_at: view.food.created_at } } : view));
    },
    densities: (_context, input) =>
      Promise.resolve(
        input.ids.map((raw): Awaited<ReturnType<CatalogForNutrition["densities"]>>[number] => {
          const food_id = FoodId.parse(raw);
          const own = this.density.get(food_id);
          const inherited = this.inherited.get(food_id);
          if (own === "conflict") {
            return { kind: "conflict", food_id, candidates: [] };
          }
          if (own !== undefined) {
            return { kind: "own", food_id, density: Density.parse(own) };
          }
          return inherited === undefined ? { kind: "unset", food_id } : { kind: "inherited", food_id, density: Density.parse(inherited.density), from: inherited.from };
        }),
      ),
    getFoods: (_context, input) =>
      Promise.resolve(
        input.ids.flatMap((id): Awaited<ReturnType<CatalogForNutrition["getFoods"]>> => {
          const found = this.foods.get(FoodId.parse(id));
          if (found === undefined) {
            return [];
          }
          const { food, prepared } = found;
          return food.kind === "category"
            ? [{ kind: "category", food }]
            : [{ kind: "product", food, product: ProductRecord.parse({ food_id: food.id, brand: null, package_size: null, loose: false, prepared, listed: true, created_at: STAMP, updated_at: STAMP }) }];
        }),
      ),
  };
}

export interface Fixture {
  readonly nutrition: NutritionModule;
  readonly world: World;
  /** A person of the household with nutrition off, until a test turns it on. */
  readonly home: RequestContext;
  /** Moves the clock forward; it never moves by itself. */
  readonly advance: (ms: number) => void;
}

/** The clock starts on Wednesday 4 March 2026. */
export function newFixture(storage: NutritionStorage = createMemoryStorage(), options: { withStock?: boolean } = {}): Fixture {
  let millis = Date.parse("2026-03-04T10:00:00.000Z");
  const world = new World();
  const nutrition = createNutrition({ storage, catalog: world.catalog, identity: world.identity, stock: options.withStock === false ? null : world.stock, now: () => timestampFromMillis(millis) });
  return {
    nutrition,
    world,
    home: contextFor({ person: world.person("Test One") }),
    advance: (ms) => {
      millis += ms;
    },
  };
}

export async function turnOn(fixture: Fixture, context: RequestContext = fixture.home): Promise<void> {
  const { updated_at } = await fixture.nutrition.getSettings(context);
  await fixture.nutrition.updateSettings(context, { tracking: true, expected_updated_at: updated_at });
}

export async function refusal(work: () => Promise<unknown>): Promise<NutritionError> {
  try {
    await work();
  } catch (error) {
    if (error instanceof NutritionFailure) {
      return error.error;
    }
    throw error;
  }
  return expect.unreachable("it was not refused");
}
