// What the nutrition tests share: the module on the in-memory adapter with fakes of the modules it asks, a clock moved
// by hand, a request context, and a way to read the code of a refusal.
import { expect } from "bun:test";
import { ExternalRefRecord, FoodRecord, InheritanceChoiceRecord, ProductRecord } from "@gramstock/catalog-contract/records";
import { HouseholdRecord, PersonRecord } from "@gramstock/identity-contract/records";
import { NutritionFailure } from "@gramstock/nutrition-contract/errors";
import type { NutritionError } from "@gramstock/nutrition-contract/errors";
import type { CatalogForNutrition, IdentityForNutrition, RecipesForNutrition, StockForNutrition } from "@gramstock/nutrition-contract/ports";
import type { NutritionStorage } from "@gramstock/nutrition-contract/storage";
import { createMemoryStorage } from "@gramstock/nutrition-memory/memory-storage";
import { DEFAULT_DENSITY, Density } from "@gramstock/shared/amounts/density";
import { timestampFromMillis } from "@gramstock/shared/dates";
import { ExternalRefId, FoodId, HouseholdId, newId, PersonId, UserId } from "@gramstock/shared/ids";
import { RequestContext } from "@gramstock/shared/request-context";
import { RecipeView, TemplateStock, TemplateView } from "@gramstock/recipes-contract/inputs";
import { RecipesFailure } from "@gramstock/recipes-contract/errors";
import { RecipeId, RecipeIngredientId, RecipeStepId, RecipeTemplateId, RecipeTemplatePartId } from "@gramstock/shared/ids";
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

  private readonly recipesById = new Map<RecipeId, RecipeView>();
  private readonly templates = new Map<RecipeTemplateId, TemplateView>();

  /** A recipe with its dish. `finished` is a weighed weight in grams; left out, it is the sum of the lines, an estimate. */
  recipe(name: string, lines: readonly (readonly [FoodId, number, { optional?: boolean }?])[], options: { finished?: number; noCooking?: boolean; loop?: FoodId[]; unconverted?: boolean; dish?: FoodId } = {}): { id: RecipeId; dish: FoodId } {
    const id = newId(RecipeId);
    const dish = options.dish ?? this.food(name, { prepared: true });
    const step = newId(RecipeStepId);
    const times = { created_at: STAMP, updated_at: STAMP };
    const sum = lines.reduce((total, [, amount]) => total + amount, 0);
    const weight = options.finished ?? (lines.length === 0 || options.unconverted === true ? null : sum);
    this.recipesById.set(
      id,
      RecipeView.parse({
        recipe: {
          id, output_food_id: dish, from_template_id: null, name, type: null, no_cooking: options.noCooking ?? false,
          finished_weight_g: options.finished === undefined ? null : options.finished * 1000, finished_weight_set_at: null,
          original_ingredients: null, original_steps: null, unconverted: options.unconverted ?? false, archived_at: null, ...times,
        },
        steps: [{ id: step, recipe_id: id, position: 0, text: "Mix.", original_text: null, ...times }],
        ingredients: lines.map(([food_id, amount, line], position) => ({
          id: newId(RecipeIngredientId), recipe_id: id, step_id: step, position, food_id,
          amount: options.unconverted === true ? null : amount * 1000, optional: line?.optional ?? false, note: null,
          original_text: options.unconverted === true ? "2 cups of test" : null, ...times,
        })),
        finished: { weight_g: weight === null ? null : weight * 1000, estimated: weight !== null && options.finished === undefined && options.noCooking !== true },
        loop: options.loop === undefined ? null : options.loop.map((food_id) => ({ recipe_id: id, food_id })),
        last_cook: null,
        stated: [],
      }),
    );
    return { id, dish };
  }

  /** A template; `there` are the foods stock has enough of. */
  template(parts: readonly { pick: number; amount: number; foods: readonly FoodId[]; optional?: boolean; name?: string }[]): RecipeTemplateId {
    const id = newId(RecipeTemplateId);
    const times = { created_at: STAMP, updated_at: STAMP };
    this.templates.set(
      id,
      TemplateView.parse({
        template: { id, name: "Test bowl", type: null, archived_at: null, ...times },
        parts: parts.map((part, position) => {
          const part_id = newId(RecipeTemplatePartId);
          return {
            id: part_id, template_id: id, position, name: part.name ?? null, min_count: part.optional === true ? 0 : part.pick, max_count: part.pick,
            instructions: null, ...times,
            rows: part.foods.map((food_id, at) => ({ part_id, food_id, position: at, amount_each: part.amount, ticked: [], ...times })),
          };
        }),
        deleted_food_ids: [],
        moved_foods: [],
        last_cooked_at: null,
      }),
    );
    return id;
  }

  readonly recipes: RecipesForNutrition = {
    getRecipe: (_context, input) => {
      const id = RecipeId.parse(input.id);
      const view = this.recipesById.get(id);
      return view === undefined ? Promise.reject(new RecipesFailure({ code: "recipe_not_found", recipe_id: id })) : Promise.resolve(view);
    },
    recipeOfFood: (_context, input) => Promise.resolve([...this.recipesById.values()].find((view) => view.recipe.output_food_id === input.food_id)?.recipe ?? null),
    getTemplate: (_context, input) => {
      const id = RecipeTemplateId.parse(input.id);
      const view = this.templates.get(id);
      return view === undefined ? Promise.reject(new RecipesFailure({ code: "template_not_found", template_id: id })) : Promise.resolve(view);
    },
    checkTemplateStock: (_context, input) => {
      const view = this.templates.get(RecipeTemplateId.parse(input.id));
      if (view === undefined) {
        return Promise.resolve(null);
      }
      return Promise.resolve(
        TemplateStock.parse({
          template_id: view.template.id,
          today: "2026-03-04",
          missing: [],
          parts: view.parts.map((part) => ({
            id: part.id,
            foods: part.rows.map((choice) => {
              const there = this.stocked.has(choice.food_id);
              return { food_id: choice.food_id, need: 0, in_stock: there ? 1_000_000 : 0, frozen: 0, relies_on: there ? "fresh" : null, date: null, date_origin: null, past: null, missing: [], expired: null };
            }),
          })),
        }),
      );
    },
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

  /** A food's Open Food Facts categories. */
  readonly categories = new Map<FoodId, string[]>();
  /** The category picked for a food whose categories disagree. */
  readonly choices = new Map<FoodId, FoodId>();

  rename(id: FoodId, name: string): void {
    const found = this.foods.get(id);
    if (found !== undefined) {
      this.foods.set(id, { ...found, food: { ...found.food, name: FoodRecord.shape.name.parse(name) } });
    }
  }

  archive(id: FoodId): void {
    this.archived.add(id);
    const found = this.foods.get(id);
    if (found !== undefined) {
      this.foods.set(id, { ...found, food: { ...found.food, archived_at: found.food.created_at } });
    }
  }

  readonly catalog: CatalogForNutrition = {
    externalRefs: (_context, input) =>
      Promise.resolve(
        input.ids.flatMap((raw) => {
          const food_id = FoodId.parse(raw);
          const source_categories = this.categories.get(food_id);
          return source_categories === undefined
            ? []
            : [ExternalRefRecord.parse({ id: newId(ExternalRefId), food_id, source: "open_food_facts", external_id: "1", name_language: null, source_categories, fetched_at: STAMP, created_at: STAMP, updated_at: STAMP })];
        }),
      ),
    ancestors: (_context, input) => {
      const above = (food: FoodId, distance: number): { category: FoodId; distance: number }[] =>
        [...this.members].flatMap(([category, inside]) => (inside.includes(food) ? [{ category, distance }, ...above(category, distance + 1)] : []));
      return Promise.resolve(above(FoodId.parse(input.id), 1));
    },
    inheritanceChoices: (_context, input) => {
      const food_id = FoodId.parse(input.id);
      const winning_category_id = this.choices.get(food_id);
      return Promise.resolve(
        winning_category_id === undefined ? [] : [InheritanceChoiceRecord.parse({ food_id, setting_key: "nutrition.food_group", winning_category_id, created_at: STAMP, updated_at: STAMP })],
      );
    },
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
            return { kind: "conflict", food_id, density: DEFAULT_DENSITY, candidates: [] };
          }
          if (own !== undefined) {
            return { kind: "own", food_id, density: Density.parse(own) };
          }
          return inherited === undefined ? { kind: "unset", food_id, density: DEFAULT_DENSITY } : { kind: "inherited", food_id, density: Density.parse(inherited.density), from: inherited.from };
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
  const nutrition = createNutrition({ storage, catalog: world.catalog, identity: world.identity, stock: options.withStock === false ? null : world.stock, recipes: world.recipes, now: () => timestampFromMillis(millis) });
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
