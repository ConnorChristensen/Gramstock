// The household's answers about food groups (I3): what a food counts as, and saying otherwise.
import type { Nutrition } from "@gramstock/nutrition-contract/api";
import { ClearFoodGroupInput, GetFoodGroupInput, SetFoodGroupInput } from "@gramstock/nutrition-contract/inputs";
import type { FoodGroupView } from "@gramstock/nutrition-contract/inputs";
import type { FoodGroupCode } from "@gramstock/nutrition-contract/limits";
import type { GroupTagRecord } from "@gramstock/nutrition-contract/records";
import type { Timestamp } from "@gramstock/shared/dates";
import type { FoodId } from "@gramstock/shared/ids";
import type { RequestContext } from "@gramstock/shared/request-context";
import { publish } from "./events.ts";
import { openGroups } from "./group-reader.ts";
import type { GroupDependencies } from "./group-reader.ts";
import { requireTracking } from "./settings.ts";
import { fail, nextVersion, parseInput, requirePermission } from "./support.ts";

export interface FoodGroupDependencies extends GroupDependencies {
  readonly now: () => Timestamp;
}

export function foodGroupOperations(deps: FoodGroupDependencies): Pick<Nutrition, "getFoodGroup" | "setFoodGroup" | "clearFoodGroup"> {
  const { storage, catalog, now } = deps;

  /** A product or category that can be tagged: a dish counts by its recipe. */
  async function requireTaggable(context: RequestContext, food_id: FoodId): Promise<void> {
    const [view] = await catalog.getFoods(context, { ids: [food_id] });
    if (view === undefined) {
      fail({ code: "food_not_found", food_id });
    }
    if (view.kind === "product" && view.product.prepared) {
      fail({ code: "food_is_dish", food_id });
    }
  }

  async function viewOf(context: RequestContext, food_id: FoodId, food_group: FoodGroupCode): Promise<FoodGroupView> {
    const found = (await (await openGroups(deps, context)).of([food_id])).get(food_id) ?? { basis: "none", in_group: false };
    const tag = await storage.transaction((tx) => tx.getGroupTag(food_id, food_group));
    return {
      food_id,
      food_group,
      in_group: found.in_group,
      basis: found.basis,
      from: found.basis === "category" ? found.from : null,
      updated_at: tag?.updated_at ?? null,
    };
  }

  return {
    async getFoodGroup(context, raw) {
      requirePermission(context, "nutrition:read");
      const { food_id, food_group } = parseInput(GetFoodGroupInput, raw);
      await requireTracking(storage, context);
      await requireTaggable(context, food_id);
      return viewOf(context, food_id, food_group);
    },

    async setFoodGroup(context, raw) {
      requirePermission(context, "nutrition:write");
      const { food_id, food_group, in_group, expected_updated_at } = parseInput(SetFoodGroupInput, raw);
      await requireTracking(storage, context);
      await requireTaggable(context, food_id);
      await storage.transaction(async (tx) => {
        const existing = await tx.getGroupTag(food_id, food_group);
        // The same again (a retry of a save that went through) changes nothing and needs no version.
        if (existing?.in_group === in_group) {
          return;
        }
        if ((existing?.updated_at ?? null) !== expected_updated_at) {
          fail({ code: "changed_since_read", current_updated_at: existing?.updated_at ?? null });
        }
        const stamp = now();
        const row: GroupTagRecord = {
          food_id,
          food_group_code: food_group,
          in_group,
          created_at: existing?.created_at ?? stamp,
          updated_at: existing === null ? stamp : nextVersion(stamp, existing.updated_at),
        };
        await tx.putGroupTag(row);
        await publish(tx, stamp, { type: "nutrition.food_group.changed", subject: food_id, data: {} });
      });
      return viewOf(context, food_id, food_group);
    },

    async clearFoodGroup(context, raw) {
      requirePermission(context, "nutrition:write");
      const { food_id, food_group, expected_updated_at } = parseInput(ClearFoodGroupInput, raw);
      await requireTracking(storage, context);
      await requireTaggable(context, food_id);
      await storage.transaction(async (tx) => {
        const existing = await tx.getGroupTag(food_id, food_group);
        if (existing === null) {
          return;
        }
        if (existing.updated_at !== expected_updated_at) {
          fail({ code: "changed_since_read", current_updated_at: existing.updated_at });
        }
        await tx.deleteGroupTag(food_id, food_group);
        await publish(tx, now(), { type: "nutrition.food_group.changed", subject: food_id, data: {} });
      });
      return viewOf(context, food_id, food_group);
    },
  };
}
