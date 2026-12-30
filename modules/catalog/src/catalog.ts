// The catalog module's rules (docs/features/b-foods): foods and categories, membership without loops,
// barcodes, archiving, the duplicate check and the household's inheritance picks. It talks to storage
// only through the storage port, so any adapter that passes the storage suite works.
// Every operation takes the request context (ERD section 12): it needs `catalog:read` or `catalog:write`. Every write is repeat-safe where the caller chose the ID
// (ERD rule 6.8) and runs in one transaction. Every change anyone can see saves an event in that
// same transaction (rule 6.11); a repeated request that changes nothing saves none.
import {
  BarcodeInput,
  BrowseInput,
  ChooseInheritanceInput,
  ClearInheritanceInput,
  CreateFoodInput,
  FindDuplicatesInput,
  FindSameProductInput,
  LikeProductsInput,
  FoodIdInput,
  GetFoodsInput,
  MembershipInput,
  ReplaceBarcodeInput,
  SaveDishInput,
  SetBarcodeInput,
  SetExternalRefInput,
  UpdateFoodInput,
  UpdatePersonSettingsInput,
  type LikeProducts,
} from "@gramstock/catalog-contract/inputs";
import type { DensityView, FoodView, PersonSettingsView } from "@gramstock/catalog-contract/inputs";
import type { Catalog } from "@gramstock/catalog-contract/api";
import type {
  BarcodeRecord,
  ExternalRefRecord,
  FoodRecord,
  InheritanceChoiceRecord,
  MembershipRecord,
  PersonSettingsRecord,
  ProductRecord,
} from "@gramstock/catalog-contract/records";
import { FoodName, SpecialCategory } from "@gramstock/catalog-contract/records";
import { isSpecialName, specialName } from "./special.ts";
import type { CatalogStorage, CatalogTransaction } from "@gramstock/catalog-contract/storage";
import { DEFAULT_DENSITY, Density, MAX_DENSITY } from "@gramstock/shared/amounts/density";
import { gram } from "@gramstock/shared/amounts/gram";
import { millilitre } from "@gramstock/shared/amounts/millilitre";
import { AmountError } from "@gramstock/shared/amounts/shared";
import type { Measure } from "@gramstock/shared/amounts/shared";
import { timestampFromMillis, timestampToMillis } from "@gramstock/shared/dates";
import type { Timestamp } from "@gramstock/shared/dates";
import { EVENT_RETENTION_DAYS, ListEventsInput } from "@gramstock/shared/events";
import { ExternalRefId, FoodId, newId } from "@gramstock/shared/ids";
import { alikeBy } from "./alike.ts";
import { resolveInherited } from "@gramstock/shared/inheritance";
import { DEFAULT_PRODUCT_NAME_FORMAT } from "@gramstock/shared/product-name";
import { duplicateKey, productKey } from "./duplicates.ts";
import type { ProductIdentity } from "./duplicates.ts";
import { eventOf, publish } from "./events.ts";
import { fail, nextVersion, parseInput, requirePermission } from "./support.ts";
import { ancestorsOf, byName, descendantsOf } from "./tree.ts";

export interface CatalogOptions {
  readonly storage: CatalogStorage;
  /** The clock; tests pass a fixed one. */
  readonly now?: () => Timestamp;
}

function systemNow(): Timestamp {
  return timestampFromMillis(Date.now());
}

/** The order barcodes are listed in: the one added first, first; those added at once, by their digits. */
function addedFirst(a: BarcodeRecord, b: BarcodeRecord): number {
  if (a.created_at !== b.created_at) {
    return a.created_at < b.created_at ? -1 : 1;
  }
  return a.barcode < b.barcode ? -1 : 1;
}

/** B19: a person who never changed their settings has the default pattern. */
function settingsView(row: PersonSettingsRecord | null): PersonSettingsView {
  return { product_name_format: row?.product_name_format ?? DEFAULT_PRODUCT_NAME_FORMAT, updated_at: row?.updated_at ?? null };
}

/** A package size as an amount of the food's measure; zero, negative or more than 3 decimals is refused. */
function packageSizeOf(measure: Measure, value: number | null): ProductRecord["package_size"] {
  if (value === null) {
    return null;
  }
  if (value === 0) {
    return fail({ code: "invalid_input", field: "package_size", reason: "too_small" });
  }
  try {
    return measure === "g" ? gram.of(value) : millilitre.of(value);
  } catch (error) {
    if (error instanceof AmountError) {
      return fail({ code: "invalid_amount", field: "package_size", reason: error.code });
    }
    throw error;
  }
}

/** A typed density in g per ml as whole thousandths; nothing, zero, more than 3 decimals or an absurd one is refused. */
function densityOf(value: number | null): FoodRecord["density_g_per_ml"] {
  if (value === null) {
    return null;
  }
  if (value === 0) {
    return fail({ code: "invalid_input", field: "density", reason: "too_small" });
  }
  if (!Number.isFinite(value)) {
    return fail({ code: "invalid_amount", field: "density", reason: "not_a_number" });
  }
  if (value < 0) {
    return fail({ code: "invalid_amount", field: "density", reason: "negative_amount" });
  }
  if (value > MAX_DENSITY) {
    return fail({ code: "invalid_amount", field: "density", reason: "amount_too_large" });
  }
  if (Number(value.toFixed(3)) !== value) {
    return fail({ code: "invalid_amount", field: "density", reason: "too_many_decimals" });
  }
  return Density.parse(Math.round(value * 1000));
}

/**
 * B6, B8: the food's own density, else the nearest categories'. Categories that disagree, and a food nothing gives one, have the default (B8a). A deleted category gives none
 * (B18), while what is above it still reaches through it.
 */
async function densityFor(tx: CatalogTransaction, food: FoodRecord): Promise<DensityView> {
  const ancestors = await ancestorsOf(tx, food.id);
  const values = new Map<FoodId, Density>();
  for (const id of [food.id, ...ancestors.map((ancestor) => ancestor.category)]) {
    const source = await tx.getFood(id);
    const density = source === null || (id !== food.id && source.archived_at !== null) ? null : source.density_g_per_ml;
    if (density !== null) {
      values.set(id, density);
    }
  }
  const found = resolveInherited({ food: food.id, ancestors, values });
  switch (found.kind) {
    case "own":
      return { kind: "own", food_id: food.id, density: found.value };
    case "inherited":
    case "chosen":
      return { kind: "inherited", food_id: food.id, density: found.value, from: found.from };
    case "conflict":
      return { kind: "conflict", food_id: food.id, density: DEFAULT_DENSITY, candidates: found.candidates.map(({ category, value }) => ({ category_id: category, density: value })) };
    case "unset":
      return { kind: "unset", food_id: food.id, density: DEFAULT_DENSITY };
  }
}

async function requireFood(tx: CatalogTransaction, id: FoodId): Promise<FoodRecord> {
  const food = await tx.getFood(id);
  return food ?? fail({ code: "food_not_found", food_id: id });
}

async function requireActiveFood(tx: CatalogTransaction, id: FoodId): Promise<FoodRecord> {
  const food = await requireFood(tx, id);
  return food.archived_at === null ? food : fail({ code: "food_archived", food_id: id });
}

async function requireProduct(tx: CatalogTransaction, id: FoodId): Promise<{ food: FoodRecord; product: ProductRecord }> {
  const food = await requireActiveFood(tx, id);
  const product = await tx.getProduct(id);
  if (food.kind !== "product" || product === null) {
    return fail({ code: "not_a_product", food_id: id });
  }
  return { food, product };
}

/** B15: another product that is the same one. Deleted products and recipes' dishes don't count. */
async function sameProduct(tx: CatalogTransaction, identity: ProductIdentity, except: FoodId): Promise<FoodRecord | null> {
  const key = productKey(identity);
  for (const food of await tx.listFoods()) {
    if (food.id === except || food.kind !== "product" || food.archived_at !== null) {
      continue;
    }
    const product = await tx.getProduct(food.id);
    if (product !== null && !product.prepared && productKey({ ...product, name: food.name, measure: food.measure }) === key) {
      return food;
    }
  }
  return null;
}

/** Refuses to make a product into one there already is (B15). */
async function requireNewProduct(tx: CatalogTransaction, identity: ProductIdentity, id: FoodId): Promise<void> {
  const same = await sameProduct(tx, identity, id);
  if (same !== null) {
    fail({ code: "product_exists", product_id: same.id });
  }
}

async function viewOf(tx: CatalogTransaction, food: FoodRecord): Promise<FoodView> {
  if (food.kind === "category") {
    return { kind: "category", food };
  }
  const product = await tx.getProduct(food.id);
  if (product === null) {
    throw new Error(`product ${food.id} has no catalog_product row`);
  }
  return { kind: "product", food, product };
}

async function viewsOf(tx: CatalogTransaction, foods: readonly FoodRecord[]): Promise<FoodView[]> {
  const views: FoodView[] = [];
  for (const food of [...foods].sort(byName)) {
    views.push(await viewOf(tx, food));
  }
  return views;
}

/** Puts `memberId` inside `categoryId` (B2). Refuses a loop; an edge that exists already is returned as it is. */
async function link(
  tx: CatalogTransaction,
  categoryId: FoodId,
  memberId: FoodId,
  stamp: Timestamp,
): Promise<MembershipRecord> {
  const category = await requireActiveFood(tx, categoryId);
  if (category.kind !== "category") {
    return fail({ code: "not_a_category", food_id: categoryId });
  }
  await requireActiveFood(tx, memberId);
  const known = (await tx.listParents(memberId)).find((edge) => edge.category_id === categoryId);
  if (known !== undefined) {
    return known;
  }
  // The edge closes a loop if the member is the category itself or already sits above it.
  const above = await ancestorsOf(tx, categoryId);
  if (categoryId === memberId || above.some((ancestor) => ancestor.category === memberId)) {
    return fail({ code: "membership_loop", category_id: categoryId, member_id: memberId });
  }
  const edge: MembershipRecord = { category_id: categoryId, member_id: memberId, created_at: stamp, updated_at: stamp };
  await tx.insertMembership(edge);
  await publish(tx, stamp, { type: "catalog.membership.changed", subject: categoryId, data: { member_id: memberId } });
  return edge;
}

/** B16: makes a category in place, or accepts the one a repeated call made before. */
async function ensureNewCategory(
  tx: CatalogTransaction,
  wanted: FoodRecord,
): Promise<void> {
  const existing = await tx.getFood(wanted.id);
  if (existing === null) {
    await tx.insertFood(wanted);
    await publish(tx, wanted.created_at, { type: "catalog.food.created", subject: wanted.id, data: {} });
    return;
  }
  const same =
    existing.kind === "category" && existing.name === wanted.name && existing.measure === wanted.measure && existing.archived_at === null;
  if (!same) {
    fail({ code: "id_in_use", food_id: wanted.id });
  }
}

/** Archives a food that exists (ERD rule 6.3); one already archived is returned as it is. */
async function archive(tx: CatalogTransaction, food: FoodRecord, now: Timestamp): Promise<FoodView> {
  if (food.archived_at !== null) {
    return viewOf(tx, food);
  }
  const stamp = nextVersion(now, food.updated_at);
  const archived: FoodRecord = { ...food, archived_at: stamp, updated_at: stamp };
  await tx.updateFood(archived);
  await publish(tx, stamp, { type: "catalog.food.archived", subject: food.id, data: {} });
  return viewOf(tx, archived);
}

/** The catalog, plus what only the host calls: the retention of events (ERD section 12, rule 7). */
export interface CatalogModule extends Catalog {
  /**
   * B20: makes each special category the household hasn't got, under its name in the household's language. A category
   * with that name already is taken for it, with what is in it. Repeating it changes nothing.
   */
  setUp(input: { readonly locale: string }): Promise<void>;
  /** Deletes the events older than 30 days; returns how many. */
  pruneEvents(): Promise<number>;
}

/** The foods of the food list: not archived, and not the dish of one planned meal (F14). */
async function listedFoods(tx: CatalogTransaction): Promise<FoodRecord[]> {
  const foods: FoodRecord[] = [];
  for (const food of await tx.listFoods()) {
    if (food.archived_at === null && (await tx.getProduct(food.id))?.listed !== false) {
      foods.push(food);
    }
  }
  return foods;
}

export function createCatalog(options: CatalogOptions): CatalogModule {
  const { storage } = options;
  const now = options.now ?? systemNow;

  return {
    async setUp({ locale }) {
      await storage.transaction(async (tx) => {
        for (const special of SpecialCategory.options) {
          const foods = await tx.listFoods();
          if (foods.some((food) => food.special === special)) {
            continue;
          }
          const stamp = now();
          const named = foods.find((food) => food.kind === "category" && food.archived_at === null && food.special === null && isSpecialName(special, food.name, locale));
          if (named === undefined) {
            const id = newId(FoodId);
            await tx.insertFood({ id, kind: "category", name: FoodName.parse(specialName(special, locale)), measure: "g", density_g_per_ml: null, density_source: null, special, archived_at: null, created_at: stamp, updated_at: stamp });
            await publish(tx, stamp, { type: "catalog.food.created", subject: id, data: {} });
          } else {
            await tx.updateFood({ ...named, special, updated_at: nextVersion(stamp, named.updated_at) });
            await publish(tx, stamp, { type: "catalog.food.changed", subject: named.id, data: {} });
          }
        }
      });
    },

    async createFood(context, raw) {
      requirePermission(context, "catalog:write");
      const input = parseInput(CreateFoodInput, raw);
      const size = input.kind === "product" ? packageSizeOf(input.measure, input.package_size) : null;
      const density = densityOf(input.density);
      if (input.kind === "product" && input.loose && input.brand !== null) {
        fail({ code: "loose_product_has_no_brand", food_id: input.id });
      }

      return storage.transaction(async (tx) => {
        const stamp = now();
        const wanted: FoodRecord = {
          id: input.id,
          kind: input.kind,
          name: input.name,
          measure: input.measure,
          density_g_per_ml: density,
          density_source: density === null ? null : "manual",
          special: null,
          archived_at: null,
          created_at: stamp,
          updated_at: stamp,
        };
        const wantedProduct: ProductRecord | null =
          input.kind === "product"
            ? { food_id: input.id, brand: input.brand, package_size: size, loose: input.loose, prepared: false, listed: true, created_at: stamp, updated_at: stamp }
            : null;

        const existing = await tx.getFood(input.id);
        if (existing === null) {
          if (wantedProduct !== null) {
            await requireNewProduct(tx, { ...wantedProduct, name: input.name, measure: input.measure }, input.id);
          }
          await tx.insertFood(wanted);
          if (wantedProduct !== null) {
            await tx.insertProduct(wantedProduct);
          }
          await publish(tx, stamp, { type: "catalog.food.created", subject: input.id, data: {} });
        } else {
          // The same request sent again: fine if it describes the food that exists, a clash otherwise.
          const product = await tx.getProduct(input.id);
          const sameFood =
            existing.kind === wanted.kind && existing.name === wanted.name && existing.measure === wanted.measure && existing.density_g_per_ml === wanted.density_g_per_ml && existing.archived_at === null;
          const sameProduct =
            wantedProduct === null
              ? product === null
              : product !== null &&
                product.brand === wantedProduct.brand &&
                product.package_size === wantedProduct.package_size &&
                product.loose === wantedProduct.loose;
          if (!sameFood || !sameProduct) {
            fail({ code: "id_in_use", food_id: input.id });
          }
        }

        for (const parent of input.parents) {
          if (parent.kind === "new") {
            // B16: the new category takes the measure of the food it is made for.
            await ensureNewCategory(tx, {
              id: parent.id,
              kind: "category",
              name: parent.name,
              measure: input.measure,
              density_g_per_ml: null,
              density_source: null,
              special: null,
              archived_at: null,
              created_at: stamp,
              updated_at: stamp,
            });
          }
          await link(tx, parent.id, input.id, stamp);
        }
        return viewOf(tx, await requireFood(tx, input.id));
      });
    },

    async updateFood(context, raw) {
      requirePermission(context, "catalog:write");
      const input = parseInput(UpdateFoodInput, raw);

      return storage.transaction(async (tx) => {
        const food = await requireActiveFood(tx, input.id);
        if (food.updated_at !== input.expected_updated_at) {
          fail({ code: "changed_since_read", food_id: food.id, current_updated_at: food.updated_at });
        }
        const touchesProduct = input.brand !== undefined || input.package_size !== undefined || input.loose !== undefined;
        const product = await tx.getProduct(food.id);
        if (touchesProduct && (food.kind !== "product" || product === null)) {
          return fail({ code: "not_a_product", food_id: food.id });
        }

        const name = input.name ?? food.name;
        if (product?.prepared === true && name !== food.name) {
          fail({ code: "food_is_dish", food_id: food.id });
        }
        const brand = input.brand === undefined ? (product?.brand ?? null) : input.brand;
        const size = input.package_size === undefined ? (product?.package_size ?? null) : packageSizeOf(food.measure, input.package_size);
        const loose = input.loose ?? product?.loose ?? false;
        if (loose && brand !== null) {
          fail({ code: "loose_product_has_no_brand", food_id: food.id });
        }

        const density = input.density === undefined ? food.density_g_per_ml : densityOf(input.density);
        const densityChanged = density !== food.density_g_per_ml;
        const foodChanged = name !== food.name || densityChanged;
        const productChanged = product !== null && (brand !== product.brand || size !== product.package_size || loose !== product.loose);
        if (!foodChanged && !productChanged) {
          return viewOf(tx, food);
        }
        // Only an edit of what tells products apart is refused, so two that are the same already can still be edited.
        if (product !== null && !product.prepared) {
          const identity = { name, measure: food.measure, brand, package_size: size, loose };
          if (productKey(identity) !== productKey({ ...product, name: food.name, measure: food.measure })) {
            await requireNewProduct(tx, identity, food.id);
          }
        }
        const stamp = nextVersion(now(), food.updated_at);
        const source = densityChanged ? (density === null ? null : "manual") : food.density_source;
        const updated: FoodRecord = { ...food, name, density_g_per_ml: density, density_source: source, updated_at: stamp };
        await tx.updateFood(updated);
        if (product !== null) {
          await tx.updateProduct({ ...product, brand, package_size: size, loose, updated_at: stamp });
        }
        // A corrected size is followed by packages of the old one (D18), so the event says which that was.
        const resized = product !== null && product.package_size !== null && size !== null && size !== product.package_size;
        const data: Record<string, string> = resized ? { previous_package_size: String(product.package_size) } : {};
        await publish(tx, stamp, { type: "catalog.food.changed", subject: food.id, data });
        return viewOf(tx, updated);
      });
    },

    async archiveFood(context, raw) {
      requirePermission(context, "catalog:write");
      const { id } = parseInput(FoodIdInput, raw);
      return storage.transaction(async (tx) => {
        const food = await requireFood(tx, id);
        if ((await tx.getProduct(id))?.prepared === true) {
          return fail({ code: "food_is_dish", food_id: id });
        }
        if (food.special !== null) {
          return fail({ code: "food_is_special", food_id: id });
        }
        return archive(tx, food, now());
      });
    },

    async saveDish(context, raw) {
      requirePermission(context, "catalog:write");
      const input = parseInput(SaveDishInput, raw);
      return storage.transaction(async (tx) => {
        const existing = await tx.getFood(input.id);
        if (existing === null) {
          const stamp = now();
          await tx.insertFood({ id: input.id, kind: "product", name: input.name, measure: "g", density_g_per_ml: null, density_source: null, special: null, archived_at: null, created_at: stamp, updated_at: stamp });
          await tx.insertProduct({ food_id: input.id, brand: null, package_size: null, loose: true, prepared: true, listed: input.listed, created_at: stamp, updated_at: stamp });
          await publish(tx, stamp, { type: "catalog.food.created", subject: input.id, data: {} });
          return viewOf(tx, await requireFood(tx, input.id));
        }
        if ((await tx.getProduct(input.id))?.prepared !== true) {
          return fail({ code: "id_in_use", food_id: input.id });
        }
        if (existing.archived_at !== null) {
          return fail({ code: "food_archived", food_id: input.id });
        }
        if (existing.name === input.name) {
          return viewOf(tx, existing);
        }
        const renamed: FoodRecord = { ...existing, name: input.name, updated_at: nextVersion(now(), existing.updated_at) };
        await tx.updateFood(renamed);
        await publish(tx, renamed.updated_at, { type: "catalog.food.changed", subject: input.id, data: {} });
        return viewOf(tx, renamed);
      });
    },

    async archiveDish(context, raw) {
      requirePermission(context, "catalog:write");
      const { id } = parseInput(FoodIdInput, raw);
      return storage.transaction(async (tx) => {
        const food = await requireFood(tx, id);
        if ((await tx.getProduct(id))?.prepared !== true) {
          return fail({ code: "not_a_dish", food_id: id });
        }
        return archive(tx, food, now());
      });
    },

    async setExternalRef(context, raw) {
      requirePermission(context, "catalog:write");
      const input = parseInput(SetExternalRefInput, raw);
      return storage.transaction(async (tx) => {
        await requireActiveFood(tx, input.food_id);
        const existing = (await tx.listExternalRefs(input.food_id)).find((ref) => ref.source === input.source && ref.external_id === input.external_id);
        if (
          existing !== undefined &&
          existing.name_language === input.name_language &&
          JSON.stringify(existing.source_categories) === JSON.stringify(input.source_categories)
        ) {
          return existing;
        }
        const stamp = existing === undefined ? now() : nextVersion(now(), existing.updated_at);
        const row: ExternalRefRecord = { ...input, id: existing?.id ?? newId(ExternalRefId), fetched_at: stamp, created_at: existing?.created_at ?? stamp, updated_at: stamp };
        await (existing === undefined ? tx.insertExternalRef(row) : tx.updateExternalRef(row));
        await publish(tx, stamp, { type: "catalog.food.changed", subject: input.food_id, data: {} });
        return row;
      });
    },

    async externalRefs(context, raw) {
      requirePermission(context, "catalog:read");
      const { ids } = parseInput(GetFoodsInput, raw);
      return storage.transaction(async (tx) => {
        const refs: ExternalRefRecord[] = [];
        for (const id of new Set(ids)) {
          refs.push(...(await tx.listExternalRefs(id)));
        }
        return refs;
      });
    },

    async getFood(context, raw) {
      requirePermission(context, "catalog:read");
      const { id } = parseInput(FoodIdInput, raw);
      return storage.transaction(async (tx) => viewOf(tx, await requireFood(tx, id)));
    },

    async getFoods(context, raw) {
      requirePermission(context, "catalog:read");
      const { ids } = parseInput(GetFoodsInput, raw);
      return storage.transaction(async (tx) => {
        const views: FoodView[] = [];
        for (const id of ids) {
          const food = await tx.getFood(id);
          if (food !== null) {
            views.push(await viewOf(tx, food));
          }
        }
        return views;
      });
    },

    async densities(context, raw) {
      requirePermission(context, "catalog:read");
      const { ids } = parseInput(GetFoodsInput, raw);
      return storage.transaction(async (tx) => {
        const views: DensityView[] = [];
        for (const id of ids) {
          const food = await tx.getFood(id);
          if (food !== null) {
            views.push(await densityFor(tx, food));
          }
        }
        return views;
      });
    },

    async listFoods(context) {
      requirePermission(context, "catalog:read");
      return storage.transaction(async (tx) => viewsOf(tx, await listedFoods(tx)));
    },

    async listLowestCategories(context) {
      requirePermission(context, "catalog:read");
      return storage.transaction(async (tx) => {
        const categories = (await tx.listFoods()).filter((food) => food.kind === "category" && food.archived_at === null);
        const live = new Set(categories.map((food) => food.id));
        const holding = new Set((await tx.listMemberships()).filter((edge) => live.has(edge.member_id)).map((edge) => edge.category_id));
        return categories
          .filter((food) => food.special === null && !holding.has(food.id))
          .sort(byName)
          .map((food) => ({ id: food.id, name: food.name }));
      });
    },

    async listMemberships(context) {
      requirePermission(context, "catalog:read");
      return storage.transaction(async (tx) => {
        const live = new Set((await tx.listFoods()).filter((food) => food.archived_at === null).map((food) => food.id));
        return (await tx.listMemberships()).filter((edge) => live.has(edge.category_id) && live.has(edge.member_id));
      });
    },

    async addMembership(context, raw) {
      requirePermission(context, "catalog:write");
      const input = parseInput(MembershipInput, raw);
      return storage.transaction((tx) => link(tx, input.category_id, input.member_id, now()));
    },

    async removeMembership(context, raw) {
      requirePermission(context, "catalog:write");
      const input = parseInput(MembershipInput, raw);
      await storage.transaction(async (tx) => {
        if (await tx.deleteMembership(input.category_id, input.member_id)) {
          await publish(tx, now(), { type: "catalog.membership.changed", subject: input.category_id, data: { member_id: input.member_id } });
        }
      });
    },

    async ancestors(context, raw) {
      requirePermission(context, "catalog:read");
      const { id } = parseInput(FoodIdInput, raw);
      return storage.transaction(async (tx) => {
        await requireFood(tx, id);
        return ancestorsOf(tx, id);
      });
    },

    async descendants(context, raw) {
      requirePermission(context, "catalog:read");
      const { id } = parseInput(FoodIdInput, raw);
      return storage.transaction(async (tx) => {
        const category = await requireFood(tx, id);
        if (category.kind !== "category") {
          return fail({ code: "not_a_category", food_id: id });
        }
        const inside: FoodRecord[] = [];
        for (const member of await descendantsOf(tx, id)) {
          inside.push(await requireFood(tx, member));
        }
        return viewsOf(tx, inside);
      });
    },

    async parents(context, raw) {
      requirePermission(context, "catalog:read");
      const { id } = parseInput(FoodIdInput, raw);
      return storage.transaction(async (tx) => {
        await requireFood(tx, id);
        const categories: FoodRecord[] = [];
        for (const edge of await tx.listParents(id)) {
          const category = await requireFood(tx, edge.category_id);
          if (category.archived_at === null) {
            categories.push(category);
          }
        }
        return viewsOf(tx, categories);
      });
    },

    async browse(context, raw) {
      requirePermission(context, "catalog:read");
      const { category_id: categoryId } = parseInput(BrowseInput, raw);
      return storage.transaction(async (tx) => {
        const shown: FoodRecord[] = [];
        if (categoryId !== null) {
          const category = await requireFood(tx, categoryId);
          if (category.kind !== "category") {
            return fail({ code: "not_a_category", food_id: categoryId });
          }
          for (const edge of await tx.listMembers(categoryId)) {
            const member = await requireFood(tx, edge.member_id);
            if (member.archived_at === null) {
              shown.push(member);
            }
          }
        } else {
          // The top level: foods with no category that is still active, so an archived category never hides what was in it.
          for (const food of await listedFoods(tx)) {
            let inActiveCategory = false;
            for (const edge of await tx.listParents(food.id)) {
              if ((await requireFood(tx, edge.category_id)).archived_at === null) {
                inActiveCategory = true;
              }
            }
            if (!inActiveCategory) {
              shown.push(food);
            }
          }
        }
        return viewsOf(tx, shown);
      });
    },

    async setBarcode(context, raw) {
      requirePermission(context, "catalog:write");
      const input = parseInput(SetBarcodeInput, raw);
      return storage.transaction(async (tx) => {
        await requireProduct(tx, input.product_id);
        const existing = await tx.getBarcode(input.barcode);
        if (existing === null) {
          const stamp = now();
          const created: BarcodeRecord = { barcode: input.barcode, product_id: input.product_id, created_at: stamp, updated_at: stamp };
          await tx.insertBarcode(created);
          await publish(tx, stamp, { type: "catalog.barcode.changed", subject: input.product_id, data: { barcode: input.barcode } });
          return created;
        }
        if (existing.product_id !== input.product_id) {
          return fail({ code: "barcode_taken", barcode: input.barcode, product_id: existing.product_id });
        }
        return existing;
      });
    },

    async replaceBarcode(context, raw) {
      requirePermission(context, "catalog:write");
      const input = parseInput(ReplaceBarcodeInput, raw);
      return storage.transaction(async (tx) => {
        await requireProduct(tx, input.product_id);
        const existing = await tx.getBarcode(input.replacement);
        if (existing !== null && existing.product_id !== input.product_id) {
          return fail({ code: "barcode_taken", barcode: input.replacement, product_id: existing.product_id });
        }
        const listed = (await tx.listBarcodes(input.product_id)).sort(addedFirst);
        const old = listed.find((row) => row.barcode === input.barcode);
        if (old !== undefined && input.barcode === input.replacement) {
          return old;
        }
        if (old === undefined && existing !== null) {
          return existing;
        }
        const stamp = now();
        let added = old?.created_at ?? stamp;
        if (old !== undefined) {
          await tx.deleteBarcode(old.barcode);
          // The first one's replacement stays first, also where another was added at the same moment and has lower digits.
          const next = listed.find((row) => row.barcode !== old.barcode && row.barcode !== input.replacement);
          if (listed[0] === old && next !== undefined && next.created_at === added && next.barcode < input.replacement) {
            added = timestampFromMillis(timestampToMillis(added) - 1);
          }
        }
        // It may be another of this product's already: then it moves.
        if (existing !== null) {
          await tx.deleteBarcode(existing.barcode);
        }
        const row: BarcodeRecord = { barcode: input.replacement, product_id: input.product_id, created_at: added, updated_at: stamp };
        await tx.insertBarcode(row);
        await publish(tx, stamp, { type: "catalog.barcode.changed", subject: input.product_id, data: { barcode: row.barcode } });
        return row;
      });
    },

    async removeBarcode(context, raw) {
      requirePermission(context, "catalog:write");
      const input = parseInput(BarcodeInput, raw);
      await storage.transaction(async (tx) => {
        const existing = await tx.getBarcode(input.barcode);
        if (existing !== null && (await tx.deleteBarcode(input.barcode))) {
          await publish(tx, now(), { type: "catalog.barcode.changed", subject: existing.product_id, data: { barcode: input.barcode } });
        }
      });
    },

    async findByBarcode(context, raw) {
      requirePermission(context, "catalog:read");
      const input = parseInput(BarcodeInput, raw);
      return storage.transaction(async (tx) => {
        const barcode = await tx.getBarcode(input.barcode);
        if (barcode === null) {
          return null;
        }
        const product = await viewOf(tx, await requireFood(tx, barcode.product_id));
        return { barcode, product };
      });
    },

    async listBarcodes(context, raw) {
      requirePermission(context, "catalog:read");
      const { id } = parseInput(FoodIdInput, raw);
      return storage.transaction(async (tx) => {
        await requireFood(tx, id);
        return (await tx.listBarcodes(id)).sort(addedFirst);
      });
    },

    async listAllBarcodes(context) {
      requirePermission(context, "catalog:read");
      return storage.transaction(async (tx) => (await tx.listAllBarcodes()).sort(addedFirst));
    },

    async findSameProduct(context, raw) {
      requirePermission(context, "catalog:read");
      const input = parseInput(FindSameProductInput, raw);
      const identity = { ...input, package_size: packageSizeOf(input.measure, input.package_size) };
      return storage.transaction(async (tx) => {
        const food = await tx.getFood(input.id);
        const product = food === null ? null : await tx.getProduct(input.id);
        if (food !== null && product !== null && productKey({ ...product, name: food.name, measure: food.measure }) === productKey(identity)) {
          return null;
        }
        const same = await sameProduct(tx, identity, input.id);
        return same === null ? null : viewOf(tx, same);
      });
    },

    async likeProducts(context, raw) {
      requirePermission(context, "catalog:read");
      const { source_categories, category_ids } = parseInput(LikeProductsInput, raw);
      return storage.transaction(async (tx) => {
        // Not deleted, and not a dish: neither says how a bought product keeps.
        const products = new Set<FoodId>();
        for (const food of await tx.listFoods()) {
          if (food.kind === "product" && food.archived_at === null && (await tx.getProduct(food.id))?.prepared === false) {
            products.add(food.id);
          }
        }
        const members: LikeProducts["members"] = [];
        for (const category_id of new Set(category_ids)) {
          for (const edge of await tx.listMembers(category_id)) {
            if (products.has(edge.member_id)) {
              members.push({ food_id: edge.member_id, category_id });
            }
          }
        }
        const refs = (await tx.listAllExternalRefs()).filter((ref) => ref.source === "open_food_facts" && products.has(ref.food_id));
        return { alike: alikeBy(source_categories, refs), members };
      });
    },

    async findDuplicates(context, raw) {
      requirePermission(context, "catalog:read");
      const input = parseInput(FindDuplicatesInput, raw);
      const key = duplicateKey(input.name);
      return storage.transaction(async (tx) => {
        const matches = (await listedFoods(tx)).filter((food) => duplicateKey(food.name) === key);
        return viewsOf(tx, matches);
      });
    },

    async chooseInheritance(context, raw) {
      requirePermission(context, "catalog:write");
      const input = parseInput(ChooseInheritanceInput, raw);
      return storage.transaction(async (tx) => {
        await requireActiveFood(tx, input.food_id);
        const above = await ancestorsOf(tx, input.food_id);
        if (!above.some((ancestor) => ancestor.category === input.winning_category_id)) {
          return fail({ code: "not_an_ancestor", food_id: input.food_id, category_id: input.winning_category_id, setting_key: input.setting_key });
        }
        const existing = await tx.getInheritanceChoice(input.food_id, input.setting_key);
        if (existing?.winning_category_id === input.winning_category_id) {
          return existing;
        }
        const stamp = now();
        const choice: InheritanceChoiceRecord = {
          food_id: input.food_id,
          setting_key: input.setting_key,
          winning_category_id: input.winning_category_id,
          created_at: existing?.created_at ?? stamp,
          updated_at: existing === null ? stamp : nextVersion(stamp, existing.updated_at),
        };
        await tx.putInheritanceChoice(choice);
        await publish(tx, stamp, { type: "catalog.inheritance.changed", subject: input.food_id, data: { setting_key: input.setting_key } });
        return choice;
      });
    },

    async clearInheritance(context, raw) {
      requirePermission(context, "catalog:write");
      const input = parseInput(ClearInheritanceInput, raw);
      await storage.transaction(async (tx) => {
        if (await tx.deleteInheritanceChoice(input.food_id, input.setting_key)) {
          await publish(tx, now(), { type: "catalog.inheritance.changed", subject: input.food_id, data: { setting_key: input.setting_key } });
        }
      });
    },

    async inheritanceChoices(context, raw) {
      requirePermission(context, "catalog:read");
      const { id } = parseInput(FoodIdInput, raw);
      return storage.transaction(async (tx) => {
        await requireFood(tx, id);
        return (await tx.listInheritanceChoices(id)).sort((a, b) => (a.setting_key < b.setting_key ? -1 : 1));
      });
    },

    async personSettings(context) {
      requirePermission(context, "catalog:read");
      return storage.transaction(async (tx) => settingsView(await tx.getPersonSettings(context.person)));
    },

    async updatePersonSettings(context, raw) {
      requirePermission(context, "catalog:write");
      const input = parseInput(UpdatePersonSettingsInput, raw);
      return storage.transaction(async (tx) => {
        const existing = await tx.getPersonSettings(context.person);
        // The same settings again (a retry of an edit that went through) change nothing and need no version.
        if (existing?.product_name_format === input.product_name_format) {
          return settingsView(existing);
        }
        if ((existing?.updated_at ?? null) !== input.expected_updated_at) {
          fail({ code: "settings_changed_since_read", current_updated_at: existing?.updated_at ?? null });
        }
        const stamp = now();
        const row: PersonSettingsRecord = {
          person_id: context.person,
          product_name_format: input.product_name_format,
          created_at: existing?.created_at ?? stamp,
          updated_at: existing === null ? stamp : nextVersion(stamp, existing.updated_at),
        };
        await tx.putPersonSettings(row);
        await publish(tx, stamp, { type: "catalog.settings.changed", subject: "settings", data: {} });
        return settingsView(row);
      });
    },

    async listEvents(context, raw) {
      requirePermission(context, "catalog:read");
      const input = parseInput(ListEventsInput, raw);
      const rows = await storage.transaction((tx) => tx.listEvents(input.after, input.limit));
      return rows.map(eventOf);
    },

    pruneEvents() {
      const cutoff = timestampFromMillis(timestampToMillis(now()) - EVENT_RETENTION_DAYS * 86_400_000);
      return storage.transaction((tx) => tx.deleteEventsBefore(cutoff));
    },
  };
}
