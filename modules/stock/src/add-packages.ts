// Putting packages into stock (D1, B3, C6) and marking foods as never kept in stock (B9a).
// A package is added sealed, with its full size as the remaining amount; a barcode with its own amount gives that instead (B3).
// A loose product has no size, so without such an amount the caller says how much. The date is the one typed from the package (C6), else the default for the
// package's state worked out from the product's shelf-life settings (C2), else the add is refused with
// `date_required`: until the reference table exists a product with no setting needs a typed
// date (decisions/stock.md). A product with no date type at all is refused first (`date_type_required`),
// so every package knows what its date means. A product whose date type is "doesn't expire" has no date (C1).
import type { FoodView } from "@gramstock/catalog-contract/inputs";
import { AddPackagesInput, ScanInInput, SetNotStockedInput } from "@gramstock/stock-contract/inputs";
import type { Stock } from "@gramstock/stock-contract/api";
import type { CatalogForStock } from "@gramstock/stock-contract/catalog-port";
import type { AddedVia, DateOrigin, PackageAmount, PackageRecord } from "@gramstock/stock-contract/records";
import type { StockStorage } from "@gramstock/stock-contract/storage";
import { addDays } from "@gramstock/shared/dates";
import type { LocalDate, Timestamp } from "@gramstock/shared/dates";
import { MovementId, newId } from "@gramstock/shared/ids";
import type { CookId, FoodId, PackageId } from "@gramstock/shared/ids";
import type { RequestContext } from "@gramstock/shared/request-context";
import { amountIn } from "./amounts.ts";
import { publish } from "./events.ts";
import { activeProductOf, foodOf, treeOf, viaCatalog } from "./catalog-access.ts";
import { movementOf } from "./movements.ts";
import { resolveShelfLife, valueOf } from "./shelf-life.ts";
import { resolveShortfalls } from "./shortfalls.ts";
import { fail, parseInput, requirePermission, todayFor } from "./support.ts";

export interface AddDeps {
  readonly storage: StockStorage;
  readonly catalog: CatalogForStock;
  readonly now: () => Timestamp;
}

export type AddOperations = Pick<Stock, "addPackages" | "scanIn" | "setNotStocked">;

type ProductView = Extract<FoodView, { kind: "product" }>;

/** D1: the size each new package gets: the scanned barcode's amount, else the product's package size, or the amount given for a loose product. */
function sizeFor(view: ProductView, amount: number | null, barcodeAmount: PackageAmount | null): PackageAmount {
  const id = view.food.id;
  if (barcodeAmount !== null) {
    return amount === null ? barcodeAmount : fail({ code: "amount_not_allowed", product_id: id });
  }
  if (view.product.loose) {
    return amount === null ? fail({ code: "amount_required", product_id: id }) : amountIn(view.food.measure, amount, "amount");
  }
  if (amount !== null) {
    return fail({ code: "amount_not_allowed", product_id: id });
  }
  return view.product.package_size ?? fail({ code: "package_size_unknown", product_id: id });
}

/** True if the package that exists is what this request would have made, so repeating the request changes nothing. */
function isSameAdd(existing: PackageRecord, wanted: { product: FoodId; size: PackageAmount; date: LocalDate | null; frozen: boolean | null; via: AddedVia; cook: CookId | null }): boolean {
  // A cook's leftovers are added by its workflow, which may repeat the step after they were opened or frozen.
  if (wanted.cook !== null) {
    return existing.product_id === wanted.product && existing.size === wanted.size && existing.cook_id === wanted.cook;
  }
  const dateMatches = wanted.date === null ? existing.date_origin === "default" : existing.date === wanted.date && existing.date_origin === "printed";
  const frozenMatches = wanted.frozen === null || existing.frozen === wanted.frozen;
  return existing.product_id === wanted.product && existing.size === wanted.size && existing.added_via === wanted.via && existing.cook_id === wanted.cook && dateMatches && frozenMatches;
}

export function addOperations({ storage, catalog, now }: AddDeps): AddOperations {
  /** Adds one package per ID, all alike, in one transaction. */
  async function addTo(
    context: RequestContext,
    view: ProductView,
    ids: readonly PackageId[],
    amount: number | null,
    typedDate: LocalDate | null,
    askedFrozen: boolean | null,
    via: AddedVia,
    cook: CookId | null = null,
    defaultDate = false,
    barcodeAmount: PackageAmount | null = null,
  ): Promise<PackageRecord[]> {
    const productId = view.food.id;
    const size = sizeFor(view, amount, barcodeAmount);
    const tree = await treeOf(catalog, context, productId);

    return storage.transaction(async (tx) => {
      const existing = new Map<PackageId, PackageRecord>();
      for (const id of ids) {
        const row = await tx.getPackage(id);
        if (row !== null) {
          if (!isSameAdd(row, { product: productId, size, date: typedDate, frozen: askedFrozen, via, cook })) {
            fail({ code: "package_id_in_use", package_id: id });
          }
          existing.set(id, row);
        }
      }
      const missing = ids.filter((id) => !existing.has(id));
      if (missing.length === 0) {
        return ids.flatMap((id) => existing.get(id) ?? []);
      }

      if ((await tx.getUntrackedFood(productId)) !== null) {
        fail({ code: "food_not_stocked", food_id: productId });
      }
      const stamp = now();
      const settings = await resolveShelfLife(tx, tree);
      const frozen = askedFrozen ?? valueOf(settings.usually_frozen) === true;
      const dateType = valueOf(settings.date_type);
      // Every package needs to know what its date means (C1), so the food needs a date type first.
      if (dateType === null) {
        return fail({ code: "date_type_required", product_id: productId });
      }

      let date: LocalDate | null;
      let origin: DateOrigin = "default";
      if (dateType === "none") {
        if (typedDate !== null) {
          fail({ code: "food_does_not_expire", product_id: productId });
        }
        date = null;
      } else if (typedDate !== null) {
        date = typedDate;
        origin = defaultDate ? "default" : "printed";
      } else {
        const days = valueOf(frozen ? settings.frozen_days : settings.sealed_days);
        if (days === null) {
          return fail({ code: "date_required", product_id: productId });
        }
        date = addDays(todayFor(context, stamp), days);
      }

      const made = new Map<PackageId, PackageRecord>();
      for (const id of missing) {
        const row: PackageRecord = {
          id,
          product_id: productId,
          size,
          remaining: size,
          opened_at: null,
          frozen,
          frozen_at: frozen ? stamp : null,
          thawed_at: null,
          date,
          date_origin: origin,
          added_via: via,
          cook_id: cook,
          removed_at: null,
          removed_as: null,
          created_at: stamp,
          updated_at: stamp,
        };
        await tx.insertPackage(row);
        await tx.insertMovement(movementOf(context, stamp, { id: newId(MovementId), package_id: id, kind: "add", amount: size, cook_id: cook }));
        await publish(tx, stamp, { type: "stock.package.changed", subject: id, data: { product_id: productId } });
        made.set(id, row);
      }
      // D11: the food has been scanned in, so there is nothing left to check, nor for a category holding it.
      await resolveShortfalls(tx, stamp, { cookId: null, foodIds: [productId, ...tree.ancestors.map((ancestor) => ancestor.category)], unresolvedOnly: true });

      // Packages that were there already come back as they are, the new ones as made, in the order asked for.
      return ids.flatMap((id) => existing.get(id) ?? made.get(id) ?? []);
    });
  }

  return {
    async addPackages(context, raw) {
      requirePermission(context, "stock:write");
      const input = parseInput(AddPackagesInput, raw);
      const view = await activeProductOf(catalog, context, input.product_id);
      return addTo(context, view, input.ids, input.amount, input.date, input.frozen, input.added_via, input.cook_id, input.date_is_default);
    },

    async scanIn(context, raw) {
      requirePermission(context, "stock:write");
      const input = parseInput(ScanInInput, raw);
      const match = await viaCatalog(() => catalog.findByBarcode(context, { barcode: input.barcode }));
      if (match === null) {
        return fail({ code: "barcode_not_found", barcode: input.barcode });
      }
      const view = await activeProductOf(catalog, context, match.barcode.product_id);
      const expected = match.barcode.packages_per_scan;
      if (input.ids.length !== expected) {
        return fail({ code: "package_count_mismatch", expected, given: input.ids.length });
      }
      return addTo(context, view, input.ids, input.amount, input.date, null, "scan", null, false, match.barcode.amount);
    },

    async setNotStocked(context, raw) {
      requirePermission(context, "stock:write");
      const input = parseInput(SetNotStockedInput, raw);
      const view = await foodOf(catalog, context, input.food_id);
      // A category holds packages through the products inside it.
      const products: FoodId[] =
        view.kind === "product"
          ? [input.food_id]
          : (await viaCatalog(() => catalog.descendants(context, { id: input.food_id }))).filter((inside) => inside.kind === "product").map((inside) => inside.food.id);

      await storage.transaction(async (tx) => {
        if (!input.not_stocked) {
          if (await tx.deleteUntrackedFood(input.food_id)) {
            await publish(tx, now(), { type: "stock.not_stocked.changed", subject: input.food_id, data: {} });
          }
          return;
        }
        if ((await tx.getUntrackedFood(input.food_id)) !== null) {
          return;
        }
        const live = await tx.listPackages({ productIds: products, liveOnly: true });
        if (live.length > 0) {
          fail({ code: "food_has_packages", food_id: input.food_id });
        }
        const stamp = now();
        await tx.insertUntrackedFood({ food_id: input.food_id, created_at: stamp, updated_at: stamp });
        await publish(tx, stamp, { type: "stock.not_stocked.changed", subject: input.food_id, data: {} });
      });
    },
  };
}
