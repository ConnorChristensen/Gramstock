// Meal shares (F3a): what part of their day a person gives each slot. Their own only, and only with nutrition on. A
// person's shares are saved as a whole.
import type { Planner } from "@gramstock/planner-contract/api";
import { SetSlotSharesInput } from "@gramstock/planner-contract/inputs";
import type { SlotShares } from "@gramstock/planner-contract/inputs";
import type { NutritionForPlanner } from "@gramstock/planner-contract/ports";
import type { PlannerStorage, PlannerTransaction } from "@gramstock/planner-contract/storage";
import type { Timestamp } from "@gramstock/shared/dates";
import type { PersonId } from "@gramstock/shared/ids";
import { personOf } from "@gramstock/shared/request-context";
import type { RequestContext } from "@gramstock/shared/request-context";
import { publish } from "./events.ts";
import { shownShares } from "./shares.ts";
import { fail, nextVersion, parseInput, requirePermission } from "./support.ts";

export interface SlotShareDependencies {
  readonly storage: PlannerStorage;
  readonly nutrition: NutritionForPlanner | undefined;
  readonly now: () => Timestamp;
}

/** The person's shares as they count now, and the version they are saved against. */
async function viewOf(tx: PlannerTransaction, person: PersonId) {
  const slots = new Map((await tx.listSlots()).map((slot) => [slot.id, slot]));
  const rows = (await tx.listSlotShares()).filter((row) => row.person_id === person);
  const [first, ...rest] = rows.map((row) => row.updated_at);
  const updated_at = first === undefined ? null : rest.reduce((latest, stamp) => (stamp > latest ? stamp : latest), first);
  const view: SlotShares = { shares: shownShares({ slots, shares: rows }, person), updated_at };
  return { view, rows, slots };
}

export function slotShareOperations(deps: SlotShareDependencies): Pick<Planner, "getSlotShares" | "setSlotShares"> {
  const { storage, nutrition, now } = deps;

  /** A4: shares are of nutrition, so only for someone who has it on. */
  async function requireTracking(context: RequestContext): Promise<void> {
    if (nutrition === undefined || !(await nutrition.listTracking(context)).person_ids.includes(personOf(context))) {
      fail({ code: "nutrition_off" });
    }
  }

  return {
    async getSlotShares(context) {
      requirePermission(context, "planner:read");
      await requireTracking(context);
      return (await storage.transaction((tx) => viewOf(tx, personOf(context)))).view;
    },

    async setSlotShares(context, raw) {
      requirePermission(context, "planner:write");
      await requireTracking(context);
      const input = parseInput(SetSlotSharesInput, raw);
      if (input.shares.length > 0 && input.shares.reduce((sum, row) => sum + row.percent, 0) !== 100) {
        fail({ code: "invalid_input", field: "shares", reason: "not_100" });
      }
      return storage.transaction(async (tx) => {
        const { view, rows, slots } = await viewOf(tx, personOf(context));
        const gone = input.shares.find((row) => slots.get(row.slot_id)?.archived_at !== null);
        if (gone !== undefined) {
          fail({ code: "slot_not_found", slot_id: gone.slot_id });
        }
        const asText = (shares: SetSlotSharesInput["shares"]) => JSON.stringify(shares.map((row) => [row.slot_id, row.percent]).sort(([a], [b]) => String(a).localeCompare(String(b))));
        // The same again (a retry of a save that went through) changes nothing and needs no version.
        if (asText(rows) === asText(input.shares)) {
          return view;
        }
        if (view.updated_at !== input.expected_updated_at) {
          fail({ code: "changed_since_read", current_updated_at: view.updated_at });
        }
        const stamp = now();
        const updated_at = view.updated_at === null ? stamp : nextVersion(stamp, view.updated_at);
        await tx.setSlotShares(
          personOf(context),
          input.shares.map(({ slot_id, percent }) => ({ person_id: personOf(context), slot_id, percent, created_at: rows.find((row) => row.slot_id === slot_id)?.created_at ?? stamp, updated_at })),
        );
        await publish(tx, stamp, { type: "planner.settings.changed", subject: "household", data: {} });
        return (await viewOf(tx, personOf(context))).view;
      });
    },
  };
}
