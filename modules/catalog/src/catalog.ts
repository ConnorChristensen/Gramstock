// The catalog module's rules (docs/features/b-foods): foods and categories, membership without loops,
// barcodes, archiving, the duplicate check and the household's inheritance picks. It talks to storage
// only through the storage port, so any adapter that passes the storage suite works.
// Every operation takes the request context (ERD section 12): it works on the context's household only
// and needs `catalog:read` or `catalog:write`. Every write is repeat-safe where the caller chose the ID
// (ERD rule 6.9) and runs in one transaction. Events come with the HTTP server (milestone 3).
import {
  BarcodeInput,
  BrowseInput,
  ChooseInheritanceInput,
  ClearInheritanceInput,
  CreateFoodInput,
  FindDuplicatesInput,
  FoodIdInput,
  MembershipInput,
  SetBarcodeInput,
  UpdateFoodInput,
} from "@gramstock/catalog-contract/inputs";
import type { BarcodeMatch, FoodView } from "@gramstock/catalog-contract/inputs";
import type {
  BarcodeRecord,
  FoodRecord,
  InheritanceChoiceRecord,
  MembershipRecord,
  ProductRecord,
} from "@gramstock/catalog-contract/records";
import type { CatalogStorage, CatalogTransaction } from "@gramstock/catalog-contract/storage";
import { gram } from "@gramstock/shared/amounts/gram";
import { millilitre } from "@gramstock/shared/amounts/millilitre";
import { AmountError } from "@gramstock/shared/amounts/shared";
import type { Measure } from "@gramstock/shared/amounts/shared";
import { timestampFromMillis } from "@gramstock/shared/dates";
import type { Timestamp } from "@gramstock/shared/dates";
import type { FoodId, HouseholdId } from "@gramstock/shared/ids";
import type { Ancestor } from "@gramstock/shared/inheritance";
import type { RequestContext } from "@gramstock/shared/request-context";
import { duplicateKey } from "./duplicates.ts";
import { fail, nextVersion, parseInput, requirePermission } from "./support.ts";
import { ancestorsOf, byName } from "./tree.ts";

export interface Catalog {
  /** B1, B16, B17: creates a product or category, with its parents and any categories made in place, in one go. */
  createFood(context: RequestContext, input: CreateFoodInput): Promise<FoodView>;
  /** Edits what the user typed. Refused with `changed_since_read` if the food changed after `expected_updated_at`. */
  updateFood(context: RequestContext, input: UpdateFoodInput): Promise<FoodView>;
  /** Archives a food (ERD rule 6.3). Repeating it changes nothing. */
  archiveFood(context: RequestContext, input: FoodIdInput): Promise<FoodView>;
  getFood(context: RequestContext, input: FoodIdInput): Promise<FoodView>;

  /** B2: puts a member inside a category. Refused if it would make a loop. Repeating it changes nothing. */
  addMembership(context: RequestContext, input: MembershipInput): Promise<MembershipRecord>;
  /** Takes a member out of a category. Repeating it changes nothing. */
  removeMembership(context: RequestContext, input: MembershipInput): Promise<void>;
  /** Every category above a food with its distance: the input of the inheritance rule (ERD section 7). */
  ancestors(context: RequestContext, input: FoodIdInput): Promise<Ancestor[]>;
  /** B10: the categories a food belongs to directly, archived ones left out. */
  parents(context: RequestContext, input: FoodIdInput): Promise<FoodView[]>;
  /** B10: what is inside one category, or the top level (foods in no category) when `category_id` is null. */
  browse(context: RequestContext, input: BrowseInput): Promise<FoodView[]>;

  /** B3: gives a product a barcode, or changes how many packages a scan adds. Repeating it changes nothing. */
  setBarcode(context: RequestContext, input: SetBarcodeInput): Promise<BarcodeRecord>;
  /** Removes a barcode. Repeating it changes nothing. */
  removeBarcode(context: RequestContext, input: BarcodeInput): Promise<void>;
  /** The product a scanned barcode belongs to, or null. An archived product is returned too: the caller decides. */
  findByBarcode(context: RequestContext, input: BarcodeInput): Promise<BarcodeMatch | null>;
  listBarcodes(context: RequestContext, input: FoodIdInput): Promise<BarcodeRecord[]>;

  /** B15: the foods whose name has the same words as `name`, ignoring case, accents and word order. */
  findDuplicates(context: RequestContext, input: FindDuplicatesInput): Promise<FoodView[]>;

  /** B6: the household's pick of which category wins a setting for a food. Repeating it changes nothing. */
  chooseInheritance(context: RequestContext, input: ChooseInheritanceInput): Promise<InheritanceChoiceRecord>;
  clearInheritance(context: RequestContext, input: ClearInheritanceInput): Promise<void>;
  /** The picks made for a food, by setting. */
  inheritanceChoices(context: RequestContext, input: FoodIdInput): Promise<InheritanceChoiceRecord[]>;
}

export interface CatalogOptions {
  readonly storage: CatalogStorage;
  /** The clock; tests pass a fixed one. */
  readonly now?: () => Timestamp;
}

function systemNow(): Timestamp {
  return timestampFromMillis(Date.now());
}

/** A package size as an amount of the food's measure; nothing, zero or more than 3 decimals is refused. */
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

async function requireFood(tx: CatalogTransaction, household: HouseholdId, id: FoodId): Promise<FoodRecord> {
  const food = await tx.getFood(household, id);
  return food ?? fail({ code: "food_not_found", food_id: id });
}

async function requireActiveFood(tx: CatalogTransaction, household: HouseholdId, id: FoodId): Promise<FoodRecord> {
  const food = await requireFood(tx, household, id);
  return food.archived_at === null ? food : fail({ code: "food_archived", food_id: id });
}

async function requireProduct(tx: CatalogTransaction, household: HouseholdId, id: FoodId): Promise<{ food: FoodRecord; product: ProductRecord }> {
  const food = await requireActiveFood(tx, household, id);
  const product = await tx.getProduct(household, id);
  if (food.kind !== "product" || product === null) {
    return fail({ code: "not_a_product", food_id: id });
  }
  return { food, product };
}

async function viewOf(tx: CatalogTransaction, food: FoodRecord): Promise<FoodView> {
  if (food.kind === "category") {
    return { kind: "category", food };
  }
  const product = await tx.getProduct(food.household_id, food.id);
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
  household: HouseholdId,
  categoryId: FoodId,
  memberId: FoodId,
  stamp: Timestamp,
): Promise<MembershipRecord> {
  const category = await requireActiveFood(tx, household, categoryId);
  if (category.kind !== "category") {
    return fail({ code: "not_a_category", food_id: categoryId });
  }
  await requireActiveFood(tx, household, memberId);
  const known = (await tx.listParents(household, memberId)).find((edge) => edge.category_id === categoryId);
  if (known !== undefined) {
    return known;
  }
  // The edge closes a loop if the member is the category itself or already sits above it.
  const above = await ancestorsOf(tx, household, categoryId);
  if (categoryId === memberId || above.some((ancestor) => ancestor.category === memberId)) {
    return fail({ code: "membership_loop", category_id: categoryId, member_id: memberId });
  }
  const edge: MembershipRecord = { household_id: household, category_id: categoryId, member_id: memberId, created_at: stamp, updated_at: stamp };
  await tx.insertMembership(edge);
  return edge;
}

/** B16: makes a category in place, or accepts the one a repeated call made before. */
async function ensureNewCategory(
  tx: CatalogTransaction,
  household: HouseholdId,
  wanted: FoodRecord,
): Promise<void> {
  const existing = await tx.getFood(household, wanted.id);
  if (existing === null) {
    await tx.insertFood(wanted);
    return;
  }
  const same =
    existing.kind === "category" && existing.name === wanted.name && existing.measure === wanted.measure && existing.archived_at === null;
  if (!same) {
    fail({ code: "id_in_use", food_id: wanted.id });
  }
}

export function createCatalog(options: CatalogOptions): Catalog {
  const { storage } = options;
  const now = options.now ?? systemNow;

  return {
    async createFood(context, raw) {
      requirePermission(context, "catalog:write");
      const input = parseInput(CreateFoodInput, raw);
      const household = context.household;
      const size = input.kind === "product" ? packageSizeOf(input.measure, input.package_size) : null;
      if (input.kind === "product" && input.loose && input.brand !== null) {
        fail({ code: "loose_product_has_no", food_id: input.id, field: "brand" });
      }

      return storage.transaction(async (tx) => {
        const stamp = now();
        const wanted: FoodRecord = {
          id: input.id,
          household_id: household,
          kind: input.kind,
          name: input.name,
          measure: input.measure,
          archived_at: null,
          created_at: stamp,
          updated_at: stamp,
        };
        const wantedProduct: ProductRecord | null =
          input.kind === "product"
            ? { food_id: input.id, household_id: household, brand: input.brand, package_size: size, loose: input.loose, created_at: stamp, updated_at: stamp }
            : null;

        const existing = await tx.getFood(household, input.id);
        if (existing === null) {
          await tx.insertFood(wanted);
          if (wantedProduct !== null) {
            await tx.insertProduct(wantedProduct);
          }
        } else {
          // The same request sent again: fine if it describes the food that exists, a clash otherwise.
          const product = await tx.getProduct(household, input.id);
          const sameFood =
            existing.kind === wanted.kind && existing.name === wanted.name && existing.measure === wanted.measure && existing.archived_at === null;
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
            await ensureNewCategory(tx, household, {
              id: parent.id,
              household_id: household,
              kind: "category",
              name: parent.name,
              measure: input.measure,
              archived_at: null,
              created_at: stamp,
              updated_at: stamp,
            });
          }
          await link(tx, household, parent.id, input.id, stamp);
        }
        return viewOf(tx, await requireFood(tx, household, input.id));
      });
    },

    async updateFood(context, raw) {
      requirePermission(context, "catalog:write");
      const input = parseInput(UpdateFoodInput, raw);
      const household = context.household;

      return storage.transaction(async (tx) => {
        const food = await requireActiveFood(tx, household, input.id);
        if (food.updated_at !== input.expected_updated_at) {
          fail({ code: "changed_since_read", food_id: food.id, current_updated_at: food.updated_at });
        }
        const touchesProduct = input.brand !== undefined || input.package_size !== undefined || input.loose !== undefined;
        const product = await tx.getProduct(household, food.id);
        if (touchesProduct && (food.kind !== "product" || product === null)) {
          return fail({ code: "not_a_product", food_id: food.id });
        }

        const name = input.name ?? food.name;
        const brand = input.brand === undefined ? (product?.brand ?? null) : input.brand;
        const size = input.package_size === undefined ? (product?.package_size ?? null) : packageSizeOf(food.measure, input.package_size);
        const loose = input.loose ?? product?.loose ?? false;
        if (loose && brand !== null) {
          fail({ code: "loose_product_has_no", food_id: food.id, field: "brand" });
        }
        if (loose && (await tx.listBarcodes(household, food.id)).length > 0) {
          fail({ code: "loose_product_has_no", food_id: food.id, field: "barcode" });
        }

        const foodChanged = name !== food.name;
        const productChanged = product !== null && (brand !== product.brand || size !== product.package_size || loose !== product.loose);
        if (!foodChanged && !productChanged) {
          return viewOf(tx, food);
        }
        const stamp = nextVersion(now(), food.updated_at);
        const updated: FoodRecord = { ...food, name, updated_at: stamp };
        await tx.updateFood(updated);
        if (product !== null) {
          await tx.updateProduct({ ...product, brand, package_size: size, loose, updated_at: stamp });
        }
        return viewOf(tx, updated);
      });
    },

    async archiveFood(context, raw) {
      requirePermission(context, "catalog:write");
      const { id } = parseInput(FoodIdInput, raw);
      return storage.transaction(async (tx) => {
        const food = await requireFood(tx, context.household, id);
        if (food.archived_at !== null) {
          return viewOf(tx, food);
        }
        const stamp = nextVersion(now(), food.updated_at);
        const archived: FoodRecord = { ...food, archived_at: stamp, updated_at: stamp };
        await tx.updateFood(archived);
        return viewOf(tx, archived);
      });
    },

    async getFood(context, raw) {
      requirePermission(context, "catalog:read");
      const { id } = parseInput(FoodIdInput, raw);
      return storage.transaction(async (tx) => viewOf(tx, await requireFood(tx, context.household, id)));
    },

    async addMembership(context, raw) {
      requirePermission(context, "catalog:write");
      const input = parseInput(MembershipInput, raw);
      return storage.transaction((tx) => link(tx, context.household, input.category_id, input.member_id, now()));
    },

    async removeMembership(context, raw) {
      requirePermission(context, "catalog:write");
      const input = parseInput(MembershipInput, raw);
      await storage.transaction((tx) => tx.deleteMembership(context.household, input.category_id, input.member_id));
    },

    async ancestors(context, raw) {
      requirePermission(context, "catalog:read");
      const { id } = parseInput(FoodIdInput, raw);
      return storage.transaction(async (tx) => {
        await requireFood(tx, context.household, id);
        return ancestorsOf(tx, context.household, id);
      });
    },

    async parents(context, raw) {
      requirePermission(context, "catalog:read");
      const { id } = parseInput(FoodIdInput, raw);
      return storage.transaction(async (tx) => {
        await requireFood(tx, context.household, id);
        const categories: FoodRecord[] = [];
        for (const edge of await tx.listParents(context.household, id)) {
          const category = await requireFood(tx, context.household, edge.category_id);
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
      const household = context.household;
      return storage.transaction(async (tx) => {
        const shown: FoodRecord[] = [];
        if (categoryId !== null) {
          const category = await requireFood(tx, household, categoryId);
          if (category.kind !== "category") {
            return fail({ code: "not_a_category", food_id: categoryId });
          }
          for (const edge of await tx.listMembers(household, categoryId)) {
            const member = await requireFood(tx, household, edge.member_id);
            if (member.archived_at === null) {
              shown.push(member);
            }
          }
        } else {
          // The top level: foods with no category that is still active, so an archived category never hides what was in it.
          for (const food of await tx.listFoods(household)) {
            if (food.archived_at !== null) {
              continue;
            }
            let inActiveCategory = false;
            for (const edge of await tx.listParents(household, food.id)) {
              if ((await requireFood(tx, household, edge.category_id)).archived_at === null) {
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
      const household = context.household;
      return storage.transaction(async (tx) => {
        const { product } = await requireProduct(tx, household, input.product_id);
        if (product.loose) {
          return fail({ code: "loose_product_has_no", food_id: input.product_id, field: "barcode" });
        }
        const existing = await tx.getBarcode(household, input.barcode);
        if (existing === null) {
          const stamp = now();
          const created: BarcodeRecord = {
            household_id: household,
            barcode: input.barcode,
            product_id: input.product_id,
            packages_per_scan: input.packages_per_scan,
            created_at: stamp,
            updated_at: stamp,
          };
          await tx.insertBarcode(created);
          return created;
        }
        if (existing.product_id !== input.product_id) {
          return fail({ code: "barcode_taken", barcode: input.barcode, product_id: existing.product_id });
        }
        if (existing.packages_per_scan === input.packages_per_scan) {
          return existing;
        }
        const changed: BarcodeRecord = { ...existing, packages_per_scan: input.packages_per_scan, updated_at: nextVersion(now(), existing.updated_at) };
        await tx.updateBarcode(changed);
        return changed;
      });
    },

    async removeBarcode(context, raw) {
      requirePermission(context, "catalog:write");
      const input = parseInput(BarcodeInput, raw);
      await storage.transaction((tx) => tx.deleteBarcode(context.household, input.barcode));
    },

    async findByBarcode(context, raw) {
      requirePermission(context, "catalog:read");
      const input = parseInput(BarcodeInput, raw);
      return storage.transaction(async (tx) => {
        const barcode = await tx.getBarcode(context.household, input.barcode);
        if (barcode === null) {
          return null;
        }
        const product = await viewOf(tx, await requireFood(tx, context.household, barcode.product_id));
        return { barcode, product };
      });
    },

    async listBarcodes(context, raw) {
      requirePermission(context, "catalog:read");
      const { id } = parseInput(FoodIdInput, raw);
      return storage.transaction(async (tx) => {
        await requireFood(tx, context.household, id);
        return (await tx.listBarcodes(context.household, id)).sort((a, b) => (a.barcode < b.barcode ? -1 : 1));
      });
    },

    async findDuplicates(context, raw) {
      requirePermission(context, "catalog:read");
      const input = parseInput(FindDuplicatesInput, raw);
      const key = duplicateKey(input.name);
      return storage.transaction(async (tx) => {
        const matches = (await tx.listFoods(context.household)).filter((food) => food.archived_at === null && duplicateKey(food.name) === key);
        return viewsOf(tx, matches);
      });
    },

    async chooseInheritance(context, raw) {
      requirePermission(context, "catalog:write");
      const input = parseInput(ChooseInheritanceInput, raw);
      const household = context.household;
      return storage.transaction(async (tx) => {
        await requireActiveFood(tx, household, input.food_id);
        const above = await ancestorsOf(tx, household, input.food_id);
        if (!above.some((ancestor) => ancestor.category === input.winning_category_id)) {
          return fail({ code: "not_an_ancestor", food_id: input.food_id, category_id: input.winning_category_id, setting_key: input.setting_key });
        }
        const existing = await tx.getInheritanceChoice(household, input.food_id, input.setting_key);
        if (existing?.winning_category_id === input.winning_category_id) {
          return existing;
        }
        const stamp = now();
        const choice: InheritanceChoiceRecord = {
          household_id: household,
          food_id: input.food_id,
          setting_key: input.setting_key,
          winning_category_id: input.winning_category_id,
          created_at: existing?.created_at ?? stamp,
          updated_at: existing === null ? stamp : nextVersion(stamp, existing.updated_at),
        };
        await tx.putInheritanceChoice(choice);
        return choice;
      });
    },

    async clearInheritance(context, raw) {
      requirePermission(context, "catalog:write");
      const input = parseInput(ClearInheritanceInput, raw);
      await storage.transaction((tx) => tx.deleteInheritanceChoice(context.household, input.food_id, input.setting_key));
    },

    async inheritanceChoices(context, raw) {
      requirePermission(context, "catalog:read");
      const { id } = parseInput(FoodIdInput, raw);
      return storage.transaction(async (tx) => {
        await requireFood(tx, context.household, id);
        return (await tx.listInheritanceChoices(context.household, id)).sort((a, b) => (a.setting_key < b.setting_key ? -1 : 1));
      });
    },
  };
}
