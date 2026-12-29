// F8, E5: what cooking a batch would take from stock. The batch is expanded level by level (`expand` in
// `cookable.ts`, as "cookable now" does it), stock does a dry run over it, and the result is turned round to
// one entry per package, with what the screen needs to say about each and about the leftovers.
import type { CookStockPlan, LeftoverPlan, PlannedPackage } from "@gramstock/recipes-contract/inputs";
import type { RecipeRecord } from "@gramstock/recipes-contract/records";
import type { StockForRecipes } from "@gramstock/recipes-contract/stock-port";
import type { AvailableView } from "@gramstock/stock-contract/inputs";
import type { DateType } from "@gramstock/stock-contract/records";
import { Millilitres } from "@gramstock/shared/amounts/millilitre";
import { MAX_AMOUNT, toNumber } from "@gramstock/shared/amounts/shared";
import { localDateOf } from "@gramstock/shared/dates";
import type { Timestamp } from "@gramstock/shared/dates";
import type { FoodId, PackageId } from "@gramstock/shared/ids";
import type { RequestContext } from "@gramstock/shared/request-context";
import { expand } from "./cookable.ts";
import type { Dish } from "./cookable.ts";
import { viaStock } from "./stock-access.ts";
import { fail } from "./support.ts";
import type { UsableLine } from "./usable.ts";

export interface Kitchen {
  readonly dishes: ReadonlyMap<FoodId, Dish>;
  readonly stock: ReadonlyMap<FoodId, AvailableView>;
}

/** What the dry run is asked for: each food's required and optional amount taken from stock, in g or ml. */
function linesOf(expansion: ReturnType<typeof expand>) {
  return [...expansion.total].flatMap(([food_id, total]) => {
    const made = expansion.made.get(food_id);
    return (["required", "optional"] as const).flatMap((part) => {
      // What a dish is made of is asked for as its ingredients, not as the dish.
      const thousandths = total[part] - (made?.[part] ?? 0);
      if (thousandths > MAX_AMOUNT * 1000) {
        return fail({ code: "invalid_amount", field: "target_g", reason: "amount_too_large" });
      }
      return thousandths === 0 ? [] : [{ food_id, amount: toNumber(Millilitres.parse(thousandths)), optional: part === "optional" }];
    });
  });
}

/** The dish a food goes into, when that is all the batch uses it for. */
function onlyDishOf(users: ReadonlySet<FoodId | null> | undefined): FoodId | null {
  const [first, second] = users ?? [];
  return second === undefined ? (first ?? null) : null;
}

export async function leftoverPlan(context: RequestContext, stock: StockForRecipes, recipe: RecipeRecord, now: Timestamp): Promise<LeftoverPlan> {
  const dish = recipe.output_food_id;
  const [held] = await viaStock(() => stock.availableMany(context, { food_ids: [dish] }));
  const shelf = await viaStock(() => stock.effectiveShelfLife(context, { food_id: dish }));
  const settings = await viaStock(() => stock.householdSettings(context));
  return {
    not_stocked: held?.status === "not_stocked",
    date_type: shelf.date_type,
    sealed_days: shelf.shelf_life?.sealed_days ?? null,
    frozen_days: shelf.shelf_life?.frozen_days ?? null,
    usually_frozen: shelf.shelf_life?.usually_frozen ?? false,
    today: localDateOf(now, context.time_zone),
    date_order: settings.printed_date_order,
  };
}

/** F15: the leftovers of a dish that isn't made yet, which has no shelf life to work a date out of. */
async function newDishLeftovers(context: RequestContext, stock: StockForRecipes, now: Timestamp): Promise<LeftoverPlan> {
  const settings = await viaStock(() => stock.householdSettings(context));
  return { not_stocked: false, date_type: "best_before", sealed_days: null, frozen_days: null, usually_frozen: false, today: localDateOf(now, context.time_zone), date_order: settings.printed_date_order };
}

/** D7a: whether the batch can be made without a package past its date, leaving optional ingredients aside. */
export function reliesOnNothingOld(plan: CookStockPlan): boolean {
  return plan.shortfalls.length === 0 && !plan.packages.some((entry) => entry.past !== null && !entry.optional);
}

/** The dry run of a batch of these (already scaled) ingredients. Writes nothing. */
export async function cookStockPlan(
  context: RequestContext,
  stock: StockForRecipes,
  kitchen: Kitchen,
  recipe: RecipeRecord | null,
  ingredients: readonly UsableLine[],
  without: readonly PackageId[],
  now: Timestamp,
): Promise<CookStockPlan> {
  const expansion = expand(ingredients, kitchen.dishes, kitchen.stock, true);
  const lines = linesOf(expansion);
  const plan = await viaStock(() => stock.planDeductions(context, { lines, without: [...without] }));

  const packages = new Map<PackageId, Omit<PlannedPackage, "date_type">>();
  const nothing: CookStockPlan["nothing"] = [];
  const shortfalls: CookStockPlan["shortfalls"] = [];
  for (const food of plan.foods) {
    if (food.status === "not_stocked") {
      continue;
    }
    const for_dish = onlyDishOf(expansion.users.get(food.food_id));
    if (food.deductions.length === 0) {
      nothing.push({ food_id: food.food_id, for_dish });
    }
    for (const entry of food.deductions) {
      const earlier = packages.get(entry.package.id);
      // A package two foods draw on (a product and a category holding it) is one entry with their sum.
      packages.set(entry.package.id, {
        package: entry.package,
        past: entry.past,
        optional: entry.optional && (earlier?.optional ?? true),
        amount: Millilitres.parse((earlier?.amount ?? 0) + entry.amount),
        for_food: earlier === undefined ? (entry.package.product_id === food.food_id ? null : food.food_id) : earlier.for_food,
        for_dish: earlier === undefined || earlier.for_dish === for_dish ? for_dish : null,
      });
    }
    if (food.short > 0) {
      shortfalls.push({ food_id: food.food_id, amount: food.short });
    }
  }

  const dateTypes = new Map<FoodId, DateType | null>();
  for (const product of new Set(Array.from(packages.values(), (entry) => entry.package.product_id))) {
    const shelf = await viaStock(() => stock.effectiveShelfLife(context, { food_id: product }));
    dateTypes.set(product, shelf.date_type);
  }
  return {
    packages: Array.from(packages.values(), (entry) => ({ ...entry, date_type: dateTypes.get(entry.package.product_id) ?? null })),
    nothing,
    shortfalls,
    leftovers: recipe === null ? await newDishLeftovers(context, stock, now) : await leftoverPlan(context, stock, recipe, now),
  };
}
