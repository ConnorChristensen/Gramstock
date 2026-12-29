// The household's shelf lives and what each product picks (C2, C2b). No two named ones share a name or values, checked in the
// transaction that writes them. A product's own values are a shelf life without a name that goes when the product picks another.
import { DEFAULT_EXPIRING_SOON_DAYS } from "@gramstock/stock-contract/records";
import { CreateShelfLifeInput, DeleteShelfLifeInput, FoodIdInput, MostPickedShelfLifeInput, SetFoodShelfLifeInput, UpdateShelfLifeInput } from "@gramstock/stock-contract/inputs";
import type { Stock } from "@gramstock/stock-contract/api";
import type { CatalogForStock } from "@gramstock/stock-contract/catalog-port";
import { UNIT_DAYS } from "@gramstock/stock-contract/records";
import type { FoodShelfLifeRecord, ShelfLifeRecord, ShelfLifeUnit } from "@gramstock/stock-contract/records";
import type { StockStorage, StockTransaction } from "@gramstock/stock-contract/storage";
import type { Timestamp } from "@gramstock/shared/dates";
import { newId, ShelfLifeId } from "@gramstock/shared/ids";
import type { FoodId } from "@gramstock/shared/ids";
import { foodOf, viaCatalog } from "./catalog-access.ts";
import { publish } from "./events.ts";
import { viewOfShelfLife } from "./shelf-life.ts";
import { fail, nextVersion, parseInput, requirePermission } from "./support.ts";

export interface ShelfLifeDeps {
  readonly storage: StockStorage;
  readonly catalog: CatalogForStock;
  readonly now: () => Timestamp;
}

export type ShelfLifeOperations = Pick<Stock, "listShelfLives" | "createShelfLife" | "updateShelfLife" | "deleteShelfLife" | "setFoodShelfLife" | "setLeftoversShelfLife" | "effectiveShelfLife" | "mostPickedShelfLife">;

type ParsedValues = ReturnType<typeof CreateShelfLifeInput.parse>;
type Values = Pick<ParsedValues, "date_type" | "sealed" | "opened" | "frozen" | "thawed" | "usually_frozen">;

/** The part of a row that says how a food keeps. */
type Kept = Omit<ShelfLifeRecord, "id" | "name" | "only_for" | "created_at" | "updated_at">;

/** The values as stored: lengths in days with their unit, none for one that doesn't expire. */
function keptOf(values: Values): Kept {
  const expires = values.date_type !== "none";
  const length = (typed: Values["sealed"]): [number | null, ShelfLifeUnit | null] => {
    if (!expires || typed === null) {
      return [null, null];
    }
    const days = typed.amount * UNIT_DAYS[typed.unit];
    return days > 36_500 ? fail({ code: "invalid_input", field: "amount", reason: "too_big" }) : [days, typed.unit];
  };
  const [sealed_days, sealed_unit] = length(values.sealed);
  const [opened_days, opened_unit] = length(values.opened);
  const [frozen_days, frozen_unit] = length(values.frozen);
  const [thawed_days, thawed_unit] = length(values.thawed);
  if (expires && sealed_days === null && opened_days === null && frozen_days === null && thawed_days === null) {
    fail({ code: "shelf_life_without_length" });
  }
  return { date_type: values.date_type, sealed_days, opened_days, frozen_days, thawed_days, sealed_unit, opened_unit, frozen_unit, thawed_unit, usually_frozen: values.usually_frozen };
}

/** Equal for two that keep a food the same way: the units don't count, only the days. */
const valuesKey = (row: Kept): string => JSON.stringify([row.date_type, row.sealed_days, row.opened_days, row.frozen_days, row.thawed_days, row.usually_frozen]);

const nameKey = (name: string): string => name.trim().replace(/\s+/gu, " ").toLowerCase();

const sameRow = (row: ShelfLifeRecord, name: string | null, kept: Kept): boolean =>
  row.name === name && valuesKey(row) === valuesKey(kept) && row.sealed_unit === kept.sealed_unit && row.opened_unit === kept.opened_unit && row.frozen_unit === kept.frozen_unit && row.thawed_unit === kept.thawed_unit;

/** C2: refuses a name or values another named shelf life has. */
async function requireUnlike(tx: StockTransaction, id: ShelfLifeId, name: string, kept: Kept): Promise<void> {
  const others = (await tx.listShelfLives()).filter((row) => row.name !== null && row.id !== id);
  const named = others.find((row) => nameKey(row.name ?? "") === nameKey(name));
  if (named !== undefined) {
    fail({ code: "shelf_life_name_taken", shelf_life_id: named.id });
  }
  const equal = others.find((row) => valuesKey(row) === valuesKey(kept));
  if (equal !== undefined) {
    fail({ code: "shelf_life_values_taken", shelf_life_id: equal.id });
  }
}

/** A named shelf life; a product's own values are not one. */
async function requireNamed(tx: StockTransaction, id: ShelfLifeId): Promise<ShelfLifeRecord> {
  const row = await tx.getShelfLife(id);
  return row === null || row.name === null ? fail({ code: "shelf_life_not_found", shelf_life_id: id }) : row;
}

/** What the leftovers shelf life is first called, by the language of the household. */
const LEFTOVERS: Readonly<Record<string, string>> = { en: "Leftovers", nl: "Restjes" };

/**
 * E5a: the shelf life a new dish gets, found by its ID so that renaming it changes nothing, and made when there is none: use by,
 * with no lengths until the household sets them. One the household already called so is taken, as no two share a name.
 */
async function leftovers(tx: StockTransaction, locale: string, stamp: Timestamp): Promise<ShelfLifeId> {
  const settings = await tx.getHouseholdSettings();
  const held = settings?.leftovers_shelf_life_id == null ? null : await tx.getShelfLife(settings.leftovers_shelf_life_id);
  if (held !== null) {
    return held.id;
  }
  const name = LEFTOVERS[new Intl.Locale(locale).language] ?? "Leftovers";
  let row = (await tx.listShelfLives()).find((other) => other.name !== null && nameKey(other.name) === nameKey(name));
  if (row === undefined) {
    const none = { sealed_days: null, opened_days: null, frozen_days: null, thawed_days: null, sealed_unit: null, opened_unit: null, frozen_unit: null, thawed_unit: null };
    row = { id: newId(ShelfLifeId), name, only_for: null, date_type: "use_by", ...none, usually_frozen: false, created_at: stamp, updated_at: stamp };
    await tx.putShelfLife(row);
    await publish(tx, stamp, { type: "stock.shelf_lives.changed", subject: row.id, data: {} });
  }
  await tx.putHouseholdSettings(
    settings === null
      ? { reminder_time: null, printed_date_order: "dmy", expiring_soon_days: DEFAULT_EXPIRING_SOON_DAYS, leftovers_shelf_life_id: row.id, created_at: stamp, updated_at: stamp }
      : { ...settings, leftovers_shelf_life_id: row.id },
  );
  return row.id;
}

export function shelfLifeOperations({ storage, catalog, now }: ShelfLifeDeps): ShelfLifeOperations {
  async function productOf(context: Parameters<Stock["setFoodShelfLife"]>[0], id: FoodId) {
    const view = await foodOf(catalog, context, id);
    return view.kind === "product" ? view : fail({ code: "not_a_product", food_id: id });
  }

  return {
    async listShelfLives(context) {
      requirePermission(context, "stock:read");
      const { named, picks } = await storage.transaction(async (tx) => ({
        named: (await tx.listShelfLives()).filter((row) => row.name !== null),
        picks: await tx.listFoodShelfLives(),
      }));
      const ids = picks.filter((pick) => pick.shelf_life_id !== null).map((pick) => pick.food_id);
      const foods = ids.length === 0 ? [] : await viaCatalog(() => catalog.getFoods(context, { ids }));
      const live = new Set(foods.filter((view) => view.food.archived_at === null).map((view) => view.food.id));
      return named
        .map((row) => ({ ...row, products: picks.filter((pick) => pick.shelf_life_id === row.id && live.has(pick.food_id)).map((pick) => pick.food_id) }))
        .sort((a, b) => nameKey(a.name ?? "").localeCompare(nameKey(b.name ?? "")));
    },

    async createShelfLife(context, raw) {
      requirePermission(context, "stock:write");
      const input = parseInput(CreateShelfLifeInput, raw);
      const kept = keptOf(input);
      return storage.transaction(async (tx) => {
        const existing = await tx.getShelfLife(input.id);
        if (existing !== null) {
          return sameRow(existing, input.name, kept) ? existing : fail({ code: "shelf_life_id_in_use", shelf_life_id: input.id });
        }
        await requireUnlike(tx, input.id, input.name, kept);
        const stamp = now();
        const row: ShelfLifeRecord = { id: input.id, name: input.name, only_for: null, ...kept, created_at: stamp, updated_at: stamp };
        await tx.putShelfLife(row);
        await publish(tx, stamp, { type: "stock.shelf_lives.changed", subject: row.id, data: {} });
        return row;
      });
    },

    async updateShelfLife(context, raw) {
      requirePermission(context, "stock:write");
      const input = parseInput(UpdateShelfLifeInput, raw);
      const kept = keptOf(input);
      return storage.transaction(async (tx) => {
        const existing = await requireNamed(tx, input.id);
        if (sameRow(existing, input.name, kept)) {
          return existing;
        }
        if (existing.updated_at !== input.expected_updated_at) {
          fail({ code: "shelf_life_edited_since_read", shelf_life_id: input.id, current_updated_at: existing.updated_at });
        }
        await requireUnlike(tx, input.id, input.name, kept);
        const stamp = now();
        const row: ShelfLifeRecord = { ...existing, ...kept, name: input.name, updated_at: nextVersion(stamp, existing.updated_at) };
        await tx.putShelfLife(row);
        await publish(tx, stamp, { type: "stock.shelf_lives.changed", subject: row.id, data: {} });
        return row;
      });
    },

    async deleteShelfLife(context, raw) {
      requirePermission(context, "stock:write");
      const input = parseInput(DeleteShelfLifeInput, raw);
      await storage.transaction(async (tx) => {
        const existing = await tx.getShelfLife(input.id);
        // Deleting what is gone already changes nothing, so a retry is safe.
        if (existing === null || existing.name === null) {
          return;
        }
        const users = (await tx.listFoodShelfLives()).filter((pick) => pick.shelf_life_id === existing.id);
        const { replace } = input;
        if (users.length > 0 && replace === null) {
          fail({ code: "shelf_life_in_use", shelf_life_id: existing.id, products: users.length });
        }
        const instead = replace?.kind === "shelf_life" ? await requireNamed(tx, replace.shelf_life_id) : null;
        if (instead?.id === existing.id) {
          fail({ code: "invalid_input", field: "replace.shelf_life_id", reason: "deleted" });
        }
        const stamp = now();
        for (const pick of users) {
          let shelfLife: ShelfLifeId | null = instead?.id ?? null;
          if (replace?.kind === "own") {
            shelfLife = newId(ShelfLifeId);
            await tx.putShelfLife({ ...existing, id: shelfLife, name: null, only_for: pick.food_id, created_at: stamp, updated_at: stamp });
          }
          const asked = existing.date_type === "use_by" ? "use_by" : "best_before";
          await tx.putFoodShelfLife({ ...pick, shelf_life_id: shelfLife, date_type: shelfLife === null ? asked : null, updated_at: nextVersion(stamp, pick.updated_at) });
          await publish(tx, stamp, { type: "stock.shelf_life.changed", subject: pick.food_id, data: {} });
        }
        await tx.deleteShelfLife(existing.id);
        const settings = await tx.getHouseholdSettings();
        if (settings?.leftovers_shelf_life_id === existing.id) {
          await tx.putHouseholdSettings({ ...settings, leftovers_shelf_life_id: null });
        }
        await publish(tx, stamp, { type: "stock.shelf_lives.changed", subject: existing.id, data: {} });
      });
    },

    async setFoodShelfLife(context, raw) {
      requirePermission(context, "stock:write");
      const input = parseInput(SetFoodShelfLifeInput, raw);
      const food = await productOf(context, input.food_id);
      if (food.food.archived_at !== null) {
        fail({ code: "food_archived", food_id: input.food_id });
      }
      const { pick } = input;
      const own = pick.kind === "own" ? keptOf(pick.values) : null;

      return storage.transaction(async (tx) => {
        const existing = await tx.getFoodShelfLife(input.food_id);
        const held = existing?.shelf_life_id == null ? null : await tx.getShelfLife(existing.shelf_life_id);
        const heldOwn = held !== null && held.name === null ? held : null;
        // The same pick again (a retry of an edit that went through) changes nothing and needs no version.
        const same =
          pick.kind === "ask"
            ? existing !== null && existing.date_type === pick.date_type
            : pick.kind === "shelf_life"
              ? held !== null && held.name !== null && held.id === pick.shelf_life_id
              : heldOwn !== null && own !== null && sameRow(heldOwn, null, own);
        if (same) {
          return viewOfShelfLife(tx, input.food_id);
        }
        if ((existing?.updated_at ?? null) !== input.expected_updated_at) {
          fail({ code: "shelf_life_changed_since_read", food_id: input.food_id, current_updated_at: existing?.updated_at ?? null });
        }
        const stamp = now();
        let shelfLife: ShelfLifeId | null = null;
        if (pick.kind === "shelf_life") {
          shelfLife = (await requireNamed(tx, pick.shelf_life_id)).id;
        } else if (own !== null) {
          shelfLife = heldOwn?.id ?? newId(ShelfLifeId);
          await tx.putShelfLife({
            id: shelfLife,
            name: null,
            only_for: input.food_id,
            ...own,
            created_at: heldOwn?.created_at ?? stamp,
            updated_at: heldOwn === null ? stamp : nextVersion(stamp, heldOwn.updated_at),
          });
        }
        const row: FoodShelfLifeRecord = {
          food_id: input.food_id,
          shelf_life_id: shelfLife,
          date_type: pick.kind === "ask" ? pick.date_type : null,
          created_at: existing?.created_at ?? stamp,
          updated_at: existing === null ? stamp : nextVersion(stamp, existing.updated_at),
        };
        await tx.putFoodShelfLife(row);
        // Only once the pick no longer names them.
        if (heldOwn !== null && heldOwn.id !== shelfLife) {
          await tx.deleteShelfLife(heldOwn.id);
        }
        await publish(tx, stamp, { type: "stock.shelf_life.changed", subject: input.food_id, data: {} });
        return viewOfShelfLife(tx, input.food_id);
      });
    },

    async setLeftoversShelfLife(context, raw) {
      requirePermission(context, "stock:write");
      const input = parseInput(FoodIdInput, raw);
      await productOf(context, input.food_id);
      await storage.transaction(async (tx) => {
        // A dish that has a pick keeps it, so this can be repeated.
        if ((await tx.getFoodShelfLife(input.food_id)) !== null) {
          return;
        }
        const stamp = now();
        const shelfLife = await leftovers(tx, context.locale, stamp);
        await tx.putFoodShelfLife({ food_id: input.food_id, shelf_life_id: shelfLife, date_type: null, created_at: stamp, updated_at: stamp });
        await publish(tx, stamp, { type: "stock.shelf_life.changed", subject: input.food_id, data: {} });
      });
    },

    async mostPickedShelfLife(context, raw) {
      requirePermission(context, "stock:read");
      const input = parseInput(MostPickedShelfLifeInput, raw);
      const among = new Set(input.product_ids);
      return storage.transaction(async (tx) => {
        const named = new Set((await tx.listShelfLives()).filter((row) => row.name !== null).map((row) => row.id));
        const picks = new Map<ShelfLifeId, FoodId[]>();
        for (const { food_id, shelf_life_id } of await tx.listFoodShelfLives()) {
          // A product's own values and asking each time suggest nothing.
          if (shelf_life_id !== null && named.has(shelf_life_id) && among.has(food_id)) {
            picks.set(shelf_life_id, [...(picks.get(shelf_life_id) ?? []), food_id]);
          }
        }
        const [first, second] = [...picks].sort(([, a], [, b]) => b.length - a.length);
        const tied = first !== undefined && second !== undefined && first[1].length === second[1].length;
        return { picked: first === undefined || tied ? null : { shelf_life_id: first[0], product_ids: first[1] } };
      });
    },

    async effectiveShelfLife(context, raw) {
      requirePermission(context, "stock:read");
      const input = parseInput(FoodIdInput, raw);
      await productOf(context, input.food_id);
      return storage.transaction((tx) => viewOfShelfLife(tx, input.food_id));
    },
  };
}
