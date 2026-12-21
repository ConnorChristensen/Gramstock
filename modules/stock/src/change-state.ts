// Opening, freezing and thawing a package (D5, D6). Each sets the package's date from the product's
// shelf-life settings for its new state (C2) and writes a movement that keeps the date it had (C9 reads
// it later). A package with no date keeps none, and a state with no shelf life set leaves the date as it
// is: nothing is guessed. Opening takes the earlier of the date it has and today + the opened shelf life,
// never a later one, as Grocy's OpenProduct does (services/StockService.php, MIT: see LICENSE).
import { PackageActionInput } from "@gramstock/stock-contract/inputs";
import type { Stock } from "@gramstock/stock-contract/api";
import type { CatalogForStock } from "@gramstock/stock-contract/catalog-port";
import type { DateOrigin, MovementKind, PackageRecord } from "@gramstock/stock-contract/records";
import type { StockStorage } from "@gramstock/stock-contract/storage";
import { addDays, earlierDate } from "@gramstock/shared/dates";
import type { LocalDate, Timestamp } from "@gramstock/shared/dates";
import type { RequestContext } from "@gramstock/shared/request-context";
import { treeOf } from "./catalog-access.ts";
import { publish } from "./events.ts";
import { earlierMovement, movementOf } from "./movements.ts";
import { valueOf } from "./shelf-life.ts";
import type { ResolvedShelfLife } from "./shelf-life.ts";
import { resolveShelfLife } from "./shelf-life.ts";
import { fail, nextVersion, parseInput, requirePermission, todayFor } from "./support.ts";

export interface StateDeps {
  readonly storage: StockStorage;
  readonly catalog: CatalogForStock;
  readonly now: () => Timestamp;
}

export type StateOperations = Pick<Stock, "openPackage" | "freezePackage" | "thawPackage">;

type StateChange = Extract<MovementKind, "open" | "freeze" | "thaw">;

interface DatePlan {
  readonly date: LocalDate | null;
  readonly origin: DateOrigin;
}

/** The package's date after the change: today + the new state's shelf life, or as it is when there is none or no date. */
function planDate(kind: StateChange, row: PackageRecord, settings: ResolvedShelfLife, today: LocalDate): DatePlan {
  const kept: DatePlan = { date: row.date, origin: row.date_origin };
  if (row.date === null) {
    return kept;
  }
  // An opened package that stays frozen keeps its frozen date: the opened shelf life is for food that is not frozen.
  if (kind === "open" && row.frozen) {
    return kept;
  }
  const days = valueOf(kind === "open" ? settings.opened_days : kind === "freeze" ? settings.frozen_days : settings.thawed_days);
  if (days === null) {
    return kept;
  }
  const worked = addDays(today, days);
  // Opening never makes the date later (D5); freezing and thawing replace it (D6).
  const date = kind === "open" ? earlierDate(row.date, worked) : worked;
  return date === row.date ? kept : { date, origin: "default" };
}

export function stateOperations({ storage, catalog, now }: StateDeps): StateOperations {
  async function change(context: RequestContext, raw: unknown, kind: StateChange): Promise<PackageRecord> {
    requirePermission(context, "stock:write");
    const input = parseInput(PackageActionInput, raw);
    const household = context.household;
    // The product's settings come from the catalog's tree, so learn the product before the transaction.
    const seen = await storage.transaction((tx) => tx.getPackage(household, input.package_id));
    if (seen === null) {
      return fail({ code: "package_not_found", package_id: input.package_id });
    }
    const tree = await treeOf(catalog, context, seen.product_id);

    return storage.transaction(async (tx) => {
      const row = await tx.getPackage(household, input.package_id);
      if (row === null) {
        return fail({ code: "package_not_found", package_id: input.package_id });
      }
      const earlier = await earlierMovement(tx, household, input.movement_id, (movement) => movement.package_id === row.id && movement.kind === kind);
      if (earlier !== null) {
        return row;
      }
      if (row.removed_at !== null) {
        return fail({ code: "package_removed", package_id: row.id });
      }
      if (kind === "open") {
        if (row.opened_at !== null) {
          return fail({ code: "package_already_open", package_id: row.id });
        }
      } else if (kind === "freeze" && row.frozen) {
        return fail({ code: "package_already_frozen", package_id: row.id });
      } else if (kind === "thaw" && !row.frozen) {
        return fail({ code: "package_not_frozen", package_id: row.id });
      }

      const stamp = now();
      const plan = planDate(kind, row, await resolveShelfLife(tx, household, tree), todayFor(context, stamp));
      const changed: PackageRecord = {
        ...row,
        date: plan.date,
        date_origin: plan.origin,
        opened_at: kind === "open" ? stamp : row.opened_at,
        frozen: kind === "freeze" ? true : kind === "thaw" ? false : row.frozen,
        frozen_at: kind === "freeze" ? stamp : row.frozen_at,
        // A thaw is remembered until the package is frozen again.
        thawed_at: kind === "thaw" ? stamp : kind === "freeze" ? null : row.thawed_at,
        updated_at: nextVersion(stamp, row.updated_at),
      };
      await tx.updatePackage(changed);
      await tx.insertMovement(movementOf(context, stamp, { id: input.movement_id, package_id: row.id, kind, previous_date: row.date }));
      await publish(tx, household, stamp, { type: "stock.package.changed", subject: row.id, data: { product_id: row.product_id } });
      return changed;
    });
  }

  return {
    openPackage: (context, input) => change(context, input, "open"),
    freezePackage: (context, input) => change(context, input, "freeze"),
    thawPackage: (context, input) => change(context, input, "thaw"),
  };
}
