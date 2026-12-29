// The nutrition module (ERD section 2): the business rules over its storage port and the ports of the modules it
// asks. `createNutrition` puts the operations together; each topic has a file of its own.
import type { Nutrition } from "@gramstock/nutrition-contract/api";
import type { CatalogForNutrition, IdentityForNutrition, RecipesForNutrition, StockForNutrition } from "@gramstock/nutrition-contract/ports";
import type { NutritionStorage } from "@gramstock/nutrition-contract/storage";
import { timestampFromMillis, timestampToMillis } from "@gramstock/shared/dates";
import type { Timestamp } from "@gramstock/shared/dates";
import { EVENT_RETENTION_DAYS, ListEventsInput } from "@gramstock/shared/events";
import { autoPortionOperations } from "./auto-portions.ts";
import { cookOperations } from "./cooks.ts";
import { dayOperations } from "./days.ts";
import { eventOf } from "./events.ts";
import { foodNutritionOperations } from "./food-nutrition.ts";
import { foodDefaultsOperations } from "./food-defaults.ts";
import { foodValuesOperations } from "./food-values.ts";
import { gapOperations } from "./gaps.ts";
import { recipeNutritionOperations } from "./recipe-nutrition.ts";
import { settingsOperations } from "./settings.ts";
import type { GuidelineFill } from "./settings.ts";
import { parseInput, requirePermission } from "./support.ts";
import { targetOperations } from "./targets.ts";
import { templateNutritionOperations } from "./template-nutrition.ts";
import { totalsOperations } from "./totals.ts";

export interface NutritionOptions {
  readonly storage: NutritionStorage;
  readonly catalog: CatalogForNutrition;
  readonly identity: IdentityForNutrition;
  /** Null when the stock module is not installed. */
  readonly stock: StockForNutrition | null;
  /** Null when the recipes module is not installed. */
  readonly recipes: RecipesForNutrition | null;
  /** Tests set it. */
  readonly now?: () => Timestamp;
}

export interface NutritionModule extends Nutrition, GuidelineFill {
  /** ERD section 12: deletes events older than 30 days, and says how many. */
  pruneEvents(): Promise<number>;
}

export function createNutrition(options: NutritionOptions): NutritionModule {
  const { storage, catalog, identity, stock, recipes } = options;
  const now = options.now ?? (() => timestampFromMillis(Date.now()));
  return {
    ...settingsOperations({ storage, identity, now }),
    ...targetOperations({ storage, identity, now }),
    ...totalsOperations({ storage, identity, catalog, stock, recipes }),
    ...autoPortionOperations({ storage, identity, catalog, stock, recipes }),
    ...cookOperations({ storage, catalog, stock, recipes, now }),
    ...dayOperations({ storage, identity, catalog, stock, recipes, now }),
    ...foodValuesOperations({ storage, catalog, now }),
    ...foodDefaultsOperations({ storage, catalog }),
    ...foodNutritionOperations({ storage, catalog, stock, recipes }),
    ...recipeNutritionOperations({ storage, catalog, stock, recipes }),
    ...templateNutritionOperations({ storage, catalog, stock, recipes }),
    ...gapOperations({ storage, catalog }),

    async listEvents(context, raw) {
      requirePermission(context, "nutrition:read");
      const input = parseInput(ListEventsInput, raw);
      return (await storage.transaction((tx) => tx.listEvents(input.after, input.limit))).map(eventOf);
    },

    pruneEvents() {
      const cutoff = timestampFromMillis(timestampToMillis(now()) - EVENT_RETENTION_DAYS * 86_400_000);
      return storage.transaction((tx) => tx.deleteEventsBefore(cutoff));
    },
  };
}
