// What cooking does to stock (D7, D11, F8, F8a): a dry run of the deductions, taking them, and undoing a
// cook. Stock knows nothing about recipes: it is given amounts of foods, and a cook's ID to mark what it did.
// Amounts are taken in the draw order (`order.ts`), over every product of a category, never from a package
// waiting for a scan-out, and nothing from a food that is never stocked (B9a). A package is counted once
// however many foods could use it, with the rule "cookable now" uses (`shareOut` in shared/).
// A package past its date is taken only for what the others don't cover, and only once the person has said so (D7a).
// A sealed package left with some in it is opened (D5). A cook is applied once; its movements and
// shortfalls are what say so, so nothing else records it.
import { StockFailure } from "@gramstock/stock-contract/errors";
import type { StockError } from "@gramstock/stock-contract/errors";
import { ApplyDeductionsInput, CookInput, PlanDeductionsInput } from "@gramstock/stock-contract/inputs";
import type { PlannedFood } from "@gramstock/stock-contract/inputs";
import type { Stock } from "@gramstock/stock-contract/api";
import type { CatalogForStock } from "@gramstock/stock-contract/catalog-port";
import { PackageAmount } from "@gramstock/stock-contract/records";
import type { MovementRecord, PackageRecord, ShortfallRecord } from "@gramstock/stock-contract/records";
import type { StockStorage, StockTransaction } from "@gramstock/stock-contract/storage";
import type { Measure } from "@gramstock/shared/amounts/shared";
import type { Timestamp } from "@gramstock/shared/dates";
import { MovementId, newId, ShortfallId } from "@gramstock/shared/ids";
import type { CookId, FoodId, PackageId } from "@gramstock/shared/ids";
import type { RequestContext } from "@gramstock/shared/request-context";
import { coveredBy, shareOut } from "@gramstock/shared/share";
import { amountIn, sumIn } from "./amounts.ts";
import { askedOf } from "./availability.ts";
import { treeOf, viaCatalog } from "./catalog-access.ts";
import type { FoodTree } from "./catalog-access.ts";
import { planDate } from "./change-state.ts";
import { publish } from "./events.ts";
import { movementOf } from "./movements.ts";
import { drawOrder, isInStock } from "./order.ts";
import { datePassed, pastDateOf, pastDates } from "./past-date.ts";
import { resolveShelfLife, valueOf } from "./shelf-life.ts";
import { resolveShortfalls } from "./shortfalls.ts";
import { fail, nextVersion, parseInput, requirePermission, todayFor } from "./support.ts";

export interface CookingDeps {
  readonly storage: StockStorage;
  readonly catalog: CatalogForStock;
  readonly now: () => Timestamp;
}

export type CookingOperations = Pick<Stock, "planDeductions" | "applyDeductions" | "undoCook" | "checkUndoCook" | "listShortfalls">;

/** The movements that no `undo` has reversed, the undos themselves left out. */
function standing(movements: readonly MovementRecord[]): MovementRecord[] {
  const reversed = new Set(movements.map((movement) => movement.reverses_id));
  return movements.filter((movement) => movement.kind !== "undo" && !reversed.has(movement.id));
}

async function packageOf(tx: StockTransaction, id: PackageId): Promise<PackageRecord> {
  return (await tx.getPackage(id)) ?? fail({ code: "package_not_found", package_id: id });
}

/** The same pairs of ID and amount, in any order. */
function samePairs(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && [...a].sort().join() === [...b].sort().join();
}

/**
 * D5, F8a: the sealed state and date a package had before a cook opened it. The date stays if something has
 * changed it since (a freeze or a thaw), as that date belongs to what happened later.
 */
function resealed(row: PackageRecord, opening: MovementRecord, history: readonly MovementRecord[]): PackageRecord {
  // The first later change of date kept the date the opening had set.
  const later = history.find((movement) => movement.id > opening.id && (movement.kind === "freeze" || movement.kind === "thaw" || movement.kind === "set_date"));
  const unchanged = later === undefined || later.previous_date === row.date;
  return {
    ...row,
    opened_at: null,
    date: unchanged ? opening.previous_date : row.date,
    date_origin: unchanged ? (opening.previous_date_origin ?? row.date_origin) : row.date_origin,
  };
}

/**
 * What undoing a cook would have to put back, or a refusal. Every reason to refuse is looked for here, before
 * anything is written.
 */
async function undoable(tx: StockTransaction, cook: CookId) {
  const movements = await tx.listCookMovements(cook);
  const reversed = new Set(movements.map((movement) => movement.reverses_id));
  const drawn = [...new Set(movements.filter((movement) => movement.kind === "deduct" && !reversed.has(movement.id)).map((movement) => movement.package_id))];
  // Leftovers this cook's undo has already taken back are done with.
  const takenBack = new Set(movements.filter((movement) => movement.kind === "undo").map((movement) => movement.package_id));
  const leftovers = (await tx.listCookPackages(cook)).filter((row) => !(row.removed_at !== null && row.removed_as === null && takenBack.has(row.id)));

  for (const id of drawn) {
    const row = await packageOf(tx, id);
    if (row.removed_at !== null) {
      fail({ code: "cook_package_removed", package_id: id, product_id: row.product_id });
    }
  }
  const adds: { row: PackageRecord; added: MovementRecord }[] = [];
  for (const row of leftovers) {
    const [added, ...since] = standing(await tx.listMovements(row.id));
    if (row.removed_at !== null || added === undefined || since.length > 0) {
      fail({ code: "cook_leftovers_touched", package_id: row.id, product_id: row.product_id });
    }
    adds.push({ row, added });
  }
  return { drawn, adds };
}

export function cookingOperations({ storage, catalog, now }: CookingDeps): CookingOperations {
  /** Takes back what `cookId` took from one package, and seals it again if no cook draws from it any more. */
  async function putBack(tx: StockTransaction, context: RequestContext, stamp: Timestamp, cookId: CookId, id: PackageId): Promise<void> {
    let row = await packageOf(tx, id);
    const history = await tx.listMovements(id);
    const left = standing(history);
    const undo = (reversed: MovementRecord) =>
      tx.insertMovement(movementOf(context, stamp, { id: newId(MovementId), package_id: id, kind: "undo", reverses_id: reversed.id, cook_id: cookId }));

    // An amount typed by hand since (D18) is what is really there, so nothing is added back on top of it and it stays open.
    const correctedSince = (earlier: MovementRecord) => left.some((each) => each.kind === "set_amount" && each.id > earlier.id);
    for (const movement of left.filter((each) => each.kind === "deduct" && each.cook_id === cookId)) {
      if (!correctedSince(movement)) {
        row = { ...row, remaining: PackageAmount.parse(row.remaining + (movement.amount ?? 0)) };
      }
      await undo(movement);
    }
    const opening = left.find((movement) => movement.kind === "open" && movement.cook_id !== null);
    const stillDrawn = left.some((movement) => movement.kind === "deduct" && movement.cook_id !== cookId);
    if (opening !== undefined && !stillDrawn && !correctedSince(opening)) {
      row = resealed(row, opening, history);
      await undo(opening);
    }
    await tx.updatePackage({ ...row, updated_at: nextVersion(stamp, row.updated_at) });
    await publish(tx, stamp, { type: "stock.package.changed", subject: id, data: { product_id: row.product_id } });
  }

  return {
    async planDeductions(context, raw) {
      requirePermission(context, "stock:read");
      const input = parseInput(PlanDeductionsInput, raw);
      const asked = await askedOf(catalog, context, input.lines.map((line) => line.food_id));
      const required = new Map<FoodId, number>();
      const optional = new Map<FoodId, number>();
      for (const [index, line] of input.lines.entries()) {
        const { measure } = asked.find((food) => food.id === line.food_id) ?? fail({ code: "food_not_found", food_id: line.food_id });
        const needed = line.optional ? optional : required;
        needed.set(line.food_id, (needed.get(line.food_id) ?? 0) + amountIn(measure, line.amount, `lines.${String(index)}.amount`));
      }

      const { inOrder, untracked } = await storage.transaction(async (tx) => {
        const notStocked = new Set<FoodId>();
        for (const food of asked) {
          if ((await tx.getUntrackedFood(food.id)) !== null) {
            notStocked.add(food.id);
          }
        }
        const productIds = [...new Set(asked.flatMap((food) => food.products.map((product) => product.id)))];
        const live = await tx.listPackages({ productIds, liveOnly: true });
        return { inOrder: live.filter((row) => isInStock(row) && !input.without.includes(row.id)).sort(drawOrder), untracked: notStocked };
      });
      const past = await pastDates({ storage, catalog }, context, inOrder, todayFor(context, now()));
      // D7a: those past their date after all the others, frozen ones included.
      const rows = [...inOrder.filter((row) => !past.has(row.id)), ...inOrder.filter((row) => past.has(row.id))];
      const lastResort = new Set(past.keys());

      const demands = asked
        .filter((food) => !untracked.has(food.id))
        .map((food) => {
          // A product measured the other way is drawn from only with a density to convert by (B ERD).
          const rates = new Map(food.products.flatMap((product) => (product.rate === null ? [] : [[product.id, product.rate] as const])));
          const from = rows.filter((row) => rates.has(row.product_id));
          const byPackage = new Map(from.map((row) => [row.id, rates.get(row.product_id) ?? 1]));
          const products = new Set(from.map((row) => row.product_id));
          return { key: food.id, sources: from.map((row) => row.id), products: products.size, exact: [...products].every((id) => id === food.id), rate: (id: PackageId) => byPackage.get(id) ?? 1 };
        });
      // Every required amount has its share before any optional one. What is taken is in each package's own unit.
      const holds = new Map<PackageId, number>(rows.map((row) => [row.id, row.remaining]));
      const shared = [required, optional].map((needed) => {
        const taken = shareOut(demands.map((demand) => ({ ...demand, wanted: needed.get(demand.key) ?? 0 })), holds, lastResort);
        for (const from of taken.values()) {
          for (const [id, amount] of from) {
            holds.set(id, (holds.get(id) ?? 0) - amount);
          }
        }
        return taken;
      });

      const foods = asked.map((food): PlannedFood => {
        if (untracked.has(food.id)) {
          return { status: "not_stocked", food_id: food.id };
        }
        const sum = (id: PackageId) => shared.reduce((total, taken) => total + (taken.get(food.id)?.get(id) ?? 0), 0);
        // In draw order, whichever part of the need took it.
        const deductions = rows
          .filter((row) => sum(row.id) > 0)
          .map((row) => ({
            package: row,
            amount: sumIn(food.products.find((product) => product.id === row.product_id)?.measure ?? food.measure, sum(row.id)),
            past: past.get(row.id) ?? null,
            optional: (shared[0]?.get(food.id)?.get(row.id) ?? 0) === 0,
          }));
        const wanted = (required.get(food.id) ?? 0) + (optional.get(food.id) ?? 0);
        const demand = demands.find((each) => each.key === food.id);
        const covered = demand === undefined ? 0 : coveredBy({ ...demand, wanted: required.get(food.id) ?? 0 }, shared[0]?.get(food.id) ?? new Map<PackageId, number>());
        const leftOut = new Map<FoodId, Measure>(
          food.products.filter((product) => product.rate === null && rows.some((row) => row.product_id === product.id)).map((product) => [product.id, product.measure]),
        );
        return {
          status: "stocked",
          food_id: food.id,
          measure: food.measure,
          needed: sumIn(food.measure, wanted),
          short: sumIn(food.measure, (required.get(food.id) ?? 0) - covered),
          left_out: Array.from(leftOut, ([product_id, measure]) => ({ product_id, measure })),
          deductions,
        };
      });
      return { foods };
    },

    async applyDeductions(context, raw) {
      requirePermission(context, "stock:write");
      const input = parseInput(ApplyDeductionsInput, raw);
      const cook = input.cook_id;
      const entries = input.deductions.filter((entry) => entry.amount !== 0);
      const shorts = input.shortfalls.filter((short) => short.amount !== 0);

      // The measures and the food tree come from the catalog, so learn the products before the writing transaction.
      const seen = await storage.transaction(async (tx) => {
        const rows: PackageRecord[] = [];
        for (const entry of entries) {
          rows.push(await packageOf(tx, entry.package_id));
        }
        return rows;
      });
      const productOf = new Map(seen.map((row) => [row.id, row.product_id]));
      const ids = [...new Set([...productOf.values(), ...shorts.map((short) => short.food_id)])];
      const found = ids.length === 0 ? [] : await viaCatalog(() => catalog.getFoods(context, { ids }));
      const measures = new Map(found.map((view) => [view.food.id, view.food.measure]));
      const measureOf = (food: FoodId): Measure => measures.get(food) ?? fail({ code: "food_not_found", food_id: food });
      const trees = new Map<FoodId, FoodTree>();
      for (const product of new Set(productOf.values())) {
        trees.set(product, await treeOf(catalog, context, product));
      }

      const takes = entries.map((entry, index) => {
        const product = productOf.get(entry.package_id) ?? fail({ code: "package_not_found", package_id: entry.package_id });
        return { ...entry, amount: amountIn(measureOf(product), entry.amount, `deductions.${String(index)}.amount`) };
      });
      const missing = shorts.map((short, index) => ({ food_id: short.food_id, amount: amountIn(measureOf(short.food_id), short.amount, `shortfalls.${String(index)}.amount`) }));

      return storage.transaction(async (tx) => {
        const took = (await tx.listCookMovements(cook)).filter((movement) => movement.kind === "deduct");
        const recorded = await tx.listShortfalls({ cookId: cook, foodIds: null, unresolvedOnly: false });
        if (took.length > 0 || recorded.length > 0) {
          const pair = (id: string, amount: number | null) => `${id}:${String(amount)}`;
          const same =
            samePairs(took.map((movement) => pair(movement.package_id, movement.amount)), takes.map((take) => pair(take.package_id, take.amount))) &&
            samePairs(recorded.map((row) => pair(row.food_id, row.amount)), missing.map((row) => pair(row.food_id, row.amount)));
          if (!same) {
            return fail({ code: "cook_applied_differently", cook_id: cook });
          }
          const rows: PackageRecord[] = [];
          for (const take of takes) {
            rows.push(await packageOf(tx, take.package_id));
          }
          return rows;
        }

        const stamp = now();
        const changed: PackageRecord[] = [];
        for (const take of takes) {
          let row = await packageOf(tx, take.package_id);
          if (row.removed_at !== null) {
            return fail({ code: "package_removed", package_id: row.id });
          }
          if (row.updated_at !== take.expected_updated_at) {
            return fail({ code: "package_changed_since_read", package_id: row.id, current_updated_at: row.updated_at });
          }
          if (take.amount > row.remaining) {
            return fail({ code: "deduction_exceeds_package", package_id: row.id });
          }
          const tree = trees.get(row.product_id) ?? fail({ code: "food_not_found", food_id: row.product_id });
          const today = todayFor(context, stamp);
          if (datePassed(row, today) && !input.past_date_ok.includes(row.id) && pastDateOf(valueOf((await resolveShelfLife(tx, tree)).date_type)) !== null) {
            return fail({ code: "package_past_date", package_id: row.id, product_id: row.product_id });
          }
          const remaining = PackageAmount.parse(row.remaining - take.amount);
          const movement = { package_id: row.id, cook_id: cook };
          // D7: to take some out of a sealed package it has been opened.
          if (row.opened_at === null && remaining > 0) {
            const plan = planDate("open", row, await resolveShelfLife(tx, tree), today);
            await tx.insertMovement(movementOf(context, stamp, { ...movement, id: newId(MovementId), kind: "open", previous_date: row.date, previous_date_origin: row.date_origin }));
            row = { ...row, opened_at: stamp, date: plan.date, date_origin: plan.origin };
          }
          row = { ...row, remaining, updated_at: nextVersion(stamp, row.updated_at) };
          await tx.updatePackage(row);
          await tx.insertMovement(movementOf(context, stamp, { ...movement, id: newId(MovementId), kind: "deduct", amount: take.amount }));
          await publish(tx, stamp, { type: "stock.package.changed", subject: row.id, data: { product_id: row.product_id } });
          changed.push(row);
        }
        for (const short of missing) {
          const row: ShortfallRecord = { id: newId(ShortfallId), ...short, cook_id: cook, occurred_at: stamp, resolved_at: null, created_at: stamp, updated_at: stamp };
          await tx.insertShortfall(row);
          await publish(tx, stamp, { type: "stock.shortfall.recorded", subject: row.food_id, data: {} });
        }
        return changed;
      });
    },

    async undoCook(context, raw) {
      requirePermission(context, "stock:write");
      const input = parseInput(CookInput, raw);
      const cook = input.cook_id;
      await storage.transaction(async (tx) => {
        const { drawn, adds } = await undoable(tx, cook);

        const stamp = now();
        for (const id of drawn) {
          await putBack(tx, context, stamp, cook, id);
        }
        for (const { row, added } of adds) {
          await tx.updatePackage({ ...row, removed_at: stamp, removed_as: null, updated_at: nextVersion(stamp, row.updated_at) });
          await tx.insertMovement(movementOf(context, stamp, { id: newId(MovementId), package_id: row.id, kind: "undo", reverses_id: added.id, cook_id: cook }));
          await publish(tx, stamp, { type: "stock.package.changed", subject: row.id, data: { product_id: row.product_id } });
        }
        await resolveShortfalls(tx, stamp, { cookId: cook, foodIds: null, unresolvedOnly: true });
      });
    },

    async checkUndoCook(context, raw) {
      requirePermission(context, "stock:read");
      const input = parseInput(CookInput, raw);
      return storage.transaction(async (tx): Promise<StockError | null> => {
        try {
          await undoable(tx, input.cook_id);
          return null;
        } catch (error) {
          if (error instanceof StockFailure) {
            return error.error;
          }
          throw error;
        }
      });
    },

    async listShortfalls(context) {
      requirePermission(context, "stock:read");
      return storage.transaction((tx) => tx.listShortfalls({ cookId: null, foodIds: null, unresolvedOnly: true }));
    },
  };
}
