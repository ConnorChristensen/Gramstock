// What the planner tests share: the module on the in-memory adapter with fakes of the modules it asks, a clock
// moved by hand, a request context, and a way to read the code of a refusal.
import { expect } from "bun:test";
import { FoodName, FoodRecord, ProductRecord } from "@gramstock/catalog-contract/records";
import { PersonRecord } from "@gramstock/identity-contract/records";
import { PlannerFailure } from "@gramstock/planner-contract/errors";
import type { PlannerError } from "@gramstock/planner-contract/errors";
import type { AddEntryInput, Meal, WeekView } from "@gramstock/planner-contract/inputs";
import type { CatalogForPlanner, IdentityForPlanner, NutritionForPlanner, RecipesForPlanner } from "@gramstock/planner-contract/ports";
import type { PlannerStorage } from "@gramstock/planner-contract/storage";
import { createMemoryStorage } from "@gramstock/planner-memory/memory-storage";
import { RecipesFailure } from "@gramstock/recipes-contract/errors";
import { CookRecord, RecipeName, RecipeRecord, TemplateRecord } from "@gramstock/recipes-contract/records";
import { LocalDate, timestampFromMillis } from "@gramstock/shared/dates";
import { CookId, FoodId, MealSlotId, newId, PersonId, PlanEntryId, RecipeId, RecipeIngredientId, RecipeStepId, RecipeTemplateId, UserId } from "@gramstock/shared/ids";
import { personOf, RequestContext } from "@gramstock/shared/request-context";
import { createPlanner } from "../src/planner.ts";
import type { PlannerModule } from "../src/planner.ts";

export function contextFor(overrides: Partial<{ role: string; permissions: string[]; time_zone: string; person: PersonId }> = {}): RequestContext & { readonly person: PersonId } {
  const context = RequestContext.parse({ user: newId(UserId), person: newId(PersonId), locale: "en-GB", time_zone: "Europe/London", role: "owner", permissions: ["planner:read", "planner:write"], ...overrides });
  return { ...context, person: personOf(context) };
}

const STAMP = "2026-01-01T00:00:00.000Z";

/** The people, recipes and foods the planner is told about, and the meals it asked stock about. */
export class World {
  readonly people: PersonRecord[] = [];
  readonly recipes = new Map<RecipeId, RecipeRecord>();
  readonly foods = new Map<FoodId, FoodRecord>();
  /** The cooks recorded: what each made, in thousandths of a gram. */
  readonly cooks = new Map<CookId, number>();
  checked: Parameters<RecipesForPlanner["checkMeals"]>[1]["meals"] = [];
  /** What a template was filled for, and whether recipes refuses it. */
  filled: Parameters<RecipesForPlanner["fillTemplate"]>[1] | null = null;
  refuse = false;
  /** What the fake stock check says is missing, by meal. */
  short = new Map<string, FoodId[]>();

  person(name: string): PersonId {
    const id = newId(PersonId);
    this.people.push(PersonRecord.parse({ id, user_id: null, display_name: name, colour: "blue", role: "member", archived_at: null, created_at: STAMP, updated_at: STAMP }));
    return id;
  }

  remove(id: PersonId): void {
    const person = this.people.find((row) => row.id === id);
    if (person !== undefined) {
      person.archived_at = timestampFromMillis(Date.parse(STAMP));
    }
  }

  recipe(name: string): RecipeId {
    const id = newId(RecipeId);
    this.recipes.set(id, RecipeRecord.parse({ id, output_food_id: newId(FoodId), from_template_id: null, of_meal: false, name, type: null, no_cooking: false, finished_weight_g: null, finished_weight_set_at: null, original_ingredients: null, original_steps: null, unconverted: false, original_text: null, original_url: null, unverified: false, archived_at: null, created_at: STAMP, updated_at: STAMP }));
    return id;
  }

  food(name: string): FoodId {
    const id = newId(FoodId);
    this.foods.set(id, FoodRecord.parse({ id, kind: "product", name, measure: "g", archived_at: null, created_at: STAMP, updated_at: STAMP }));
    return id;
  }

  readonly identity: IdentityForPlanner = {
    listPeople: () => Promise.resolve(this.people.map((row) => ({ ...row }))),
  };

  readonly catalog: CatalogForPlanner = {
    getFoods: (_context, input) =>
      Promise.resolve(
        input.ids.flatMap((id) => {
          const food = this.foods.get(FoodId.parse(id));
          return food === undefined ? [] : [{ kind: "product" as const, food, product: ProductRecord.parse({ food_id: food.id, brand: null, package_size: null, loose: false, prepared: false, listed: true, created_at: STAMP, updated_at: STAMP }) }];
        }),
      ),
  };

  readonly recipesPort: RecipesForPlanner = {
    getRecipe: (_context, input) => {
      const recipe = this.recipes.get(RecipeId.parse(input.id)) ?? expect.unreachable("no such recipe");
      return Promise.resolve({ recipe, steps: [], ingredients: [], finished: { weight_g: null, estimated: true }, loop: null, last_cook: null, stated: [] });
    },
    getCook: (context, input) => {
      const id = CookId.parse(input.cook_id);
      const batch_g = this.cooks.get(id) ?? expect.unreachable("no such cook");
      return Promise.resolve(CookRecord.parse({ id, recipe_id: newId(RecipeId), cooked_at: STAMP, person_id: context.person, batch_g, undone_at: null, created_at: STAMP, updated_at: STAMP }));
    },
    fillTemplate: (_context, input) => {
      this.filled = input;
      if (this.refuse) {
        return Promise.reject(new RecipesFailure({ code: "template_archived", template_id: RecipeTemplateId.parse(input.template_id) }));
      }
      return Promise.resolve({ template: TemplateRecord.parse({ id: input.template_id, name: "Test Bowl", type: null, archived_at: null, created_at: STAMP, updated_at: STAMP }), parts: [] });
    },
    prepareBowl: (_context, input) =>
      Promise.resolve({
        recipe_id: RecipeId.parse(input.recipe_id), output_food_id: FoodId.parse(input.output_food_id), template_id: RecipeTemplateId.parse(input.template_id),
        name: RecipeName.parse("Test Bowl"), dish_name: FoodName.parse("Test Bowl"), steps: [],
        ingredients: [{ id: newId(RecipeIngredientId), step_id: newId(RecipeStepId), food_id: this.food("Test rice"), amount: 100 * input.people, optional: false, note: null }],
        portion_g: 100,
      }),
    checkMeals: (_context, input) => {
      this.checked = input.meals;
      return Promise.resolve(input.meals.map((meal) => ({ id: meal.id, missing: this.short.get(meal.id) ?? [] })));
    },
  };
}

export interface Fixture {
  readonly planner: PlannerModule;
  readonly world: World;
  readonly home: RequestContext;
  /** The slots made at set up: breakfast, lunch, dinner, snacks. */
  readonly slots: readonly MealSlotId[];
  /** Moves the clock forward; it never moves by itself. */
  readonly advance: (ms: number) => void;
}

/** The clock starts on Wednesday 4 March 2026. */
export async function newFixture(storage: PlannerStorage = createMemoryStorage(), options: { nutrition?: NutritionForPlanner } = {}): Promise<Fixture> {
  let millis = Date.parse("2026-03-04T10:00:00.000Z");
  const world = new World();
  const planner = createPlanner({ storage, catalog: world.catalog, identity: world.identity, recipes: world.recipesPort, ...options, now: () => timestampFromMillis(millis) });
  await planner.setUp({ locale: "en-GB", country: "GB" });
  const home = contextFor();
  return {
    planner,
    world,
    home,
    slots: (await planner.getSlots(home)).slots.map((slot) => slot.id),
    advance: (ms) => {
      millis += ms;
    },
  };
}

export const day = (text: string): LocalDate => LocalDate.parse(text);

export function portion(person_id: PersonId, grams: number) {
  return { person_id, grams, origin: "manual" as const };
}

/** Adds a meal and returns its ID. */
export async function add(fixture: Fixture, date: string, slot: number, what: AddEntryInput["what"], portions: AddEntryInput["portions"]): Promise<PlanEntryId> {
  const id = newId(PlanEntryId);
  await fixture.planner.addEntry(fixture.home, { id, date: day(date), slot_id: fixture.slots[slot] ?? expect.unreachable("no such slot"), what, portions });
  return id;
}

export async function week(fixture: Fixture, date: string | null = null): Promise<WeekView> {
  return fixture.planner.getWeek(fixture.home, { date: date === null ? null : day(date) });
}

export async function mealOf(fixture: Fixture, id: PlanEntryId, date: string | null = null): Promise<Meal> {
  return (await week(fixture, date)).meals.find((meal) => meal.id === id) ?? expect.unreachable("the meal isn't in the week");
}

export async function refusal(work: () => Promise<unknown>): Promise<PlannerError> {
  try {
    await work();
  } catch (error) {
    if (error instanceof PlannerFailure) {
      return error.error;
    }
    throw error;
  }
  return expect.unreachable("it was not refused");
}
