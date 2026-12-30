// The catalog's operations as other code sees them (ERD section 3): what callers send and get back, in
// the contract's own types. The module implements it (`createCatalog` in `src/`); another module that needs
// the food list (stock) depends on this interface, or the part of it it uses, and never on the code.
// Every operation takes the request context.
import type { Ancestor } from "@gramstock/shared/inheritance";
import type { ListEventsInput } from "@gramstock/shared/events";
import type { RequestContext } from "@gramstock/shared/request-context";
import type { CatalogEvent } from "./events.ts";
import type {
  BarcodeInput,
  BarcodeMatch,
  BrowseInput,
  ChooseInheritanceInput,
  ClearInheritanceInput,
  CreateFoodInput,
  DensityView,
  FindDuplicatesInput,
  FindSameProductInput,
  LikeProducts,
  LikeProductsInput,
  LowestCategory,
  FoodIdInput,
  FoodView,
  GetFoodsInput,
  MembershipInput,
  PersonSettingsView,
  SaveDishInput,
  ReplaceBarcodeInput,
  SetBarcodeInput,
  SetExternalRefInput,
  UpdateFoodInput,
  UpdatePersonSettingsInput,
} from "./inputs.ts";
import type { BarcodeRecord, ExternalRefRecord, InheritanceChoiceRecord, MembershipRecord } from "./records.ts";

export interface Catalog {
  /** B1, B16, B17: creates a product or category, with its parents and any categories made in place, in one go. */
  createFood(context: RequestContext, input: CreateFoodInput): Promise<FoodView>;
  /**
   * E1, for the recipes module: makes a recipe's dish (a loose `prepared` product in grams) or renames it.
   * Refused if the ID is another food's, or the dish is archived. Repeating it changes nothing.
   */
  saveDish(context: RequestContext, input: SaveDishInput): Promise<FoodView>;
  /** For the recipes module: archives a recipe's dish with its recipe. Refused for any other food. Repeating it changes nothing. */
  archiveDish(context: RequestContext, input: FoodIdInput): Promise<FoodView>;
  /** Edits what the user typed. Refused with `changed_since_read` if the food changed after `expected_updated_at`, and with `food_is_dish` for a new name of a recipe's dish. */
  updateFood(context: RequestContext, input: UpdateFoodInput): Promise<FoodView>;
  /** Archives a food (ERD rule 6.3). Refused for a recipe's dish. Repeating it changes nothing. */
  archiveFood(context: RequestContext, input: FoodIdInput): Promise<FoodView>;
  getFood(context: RequestContext, input: FoodIdInput): Promise<FoodView>;
  /** The foods with these IDs, archived ones too, in the order asked. An ID that is no food of the household is left out. */
  getFoods(context: RequestContext, input: GetFoodsInput): Promise<FoodView[]>;
  /** B6, B8: the density that applies to each of these foods, in the order asked. An ID that is no food of the household is left out. */
  densities(context: RequestContext, input: GetFoodsInput): Promise<DensityView[]>;
  /** B10, D1: every food that is not archived, products and categories, by name: what a screen searches when someone picks a food. The dish of one planned meal is left out (F14); `getFoods` still reads it. */
  listFoods(context: RequestContext): Promise<FoodView[]>;
  /**
   * K6: the categories that aren't deleted, have no other category inside them and aren't special ones (B20), by name.
   * A deleted category inside one doesn't count.
   */
  listLowestCategories(context: RequestContext): Promise<LowestCategory[]>;

  /** B2: puts a member inside a category. Refused if it would make a loop. Repeating it changes nothing. */
  addMembership(context: RequestContext, input: MembershipInput): Promise<MembershipRecord>;
  /** Takes a member out of a category. Repeating it changes nothing. */
  removeMembership(context: RequestContext, input: MembershipInput): Promise<void>;
  /** D13: every membership edge between foods that are not archived, so a screen can group hundreds of foods by category with one call. */
  listMemberships(context: RequestContext): Promise<MembershipRecord[]>;
  /** Every category above a food with its distance: the input of the inheritance rule (ERD section 7). */
  ancestors(context: RequestContext, input: FoodIdInput): Promise<Ancestor[]>;
  /** B2, D4: every food inside a category at any depth, each once however many paths lead to it, by name. Archived ones are included (stock keeps their packages): the caller reads `archived_at`. Refused for a product. */
  descendants(context: RequestContext, input: FoodIdInput): Promise<FoodView[]>;
  /** B10: the categories a food belongs to directly, archived ones left out. */
  parents(context: RequestContext, input: FoodIdInput): Promise<FoodView[]>;
  /** B10: what is inside one category, or the top level (foods in no category) when `category_id` is null. */
  browse(context: RequestContext, input: BrowseInput): Promise<FoodView[]>;

  /** B3: gives a product a barcode (a loose product too, B4: scanning it means "ask how much", which is stock's job). Repeating it changes nothing. */
  setBarcode(context: RequestContext, input: SetBarcodeInput): Promise<BarcodeRecord>;
  /**
   * B3: puts another barcode where one of a product's was, so it takes that one's place in `listBarcodes`; the product's
   * others stay. If the old one isn't the product's (any more), the new one is only added. Repeating it changes nothing.
   */
  replaceBarcode(context: RequestContext, input: ReplaceBarcodeInput): Promise<BarcodeRecord>;
  /** Removes a barcode. Repeating it changes nothing. */
  removeBarcode(context: RequestContext, input: BarcodeInput): Promise<void>;
  /** The product a scanned barcode belongs to, or null. An archived product is returned too: the caller decides. */
  findByBarcode(context: RequestContext, input: BarcodeInput): Promise<BarcodeMatch | null>;
  /** A product's barcodes, the one added first first. */
  listBarcodes(context: RequestContext, input: FoodIdInput): Promise<BarcodeRecord[]>;
  /** Every barcode, so a screen knows which products have one (D3). */
  listAllBarcodes(context: RequestContext): Promise<BarcodeRecord[]>;

  /** B13: records where a food was filled in from, or what that source now says about it. Repeating it changes nothing. */
  setExternalRef(context: RequestContext, input: SetExternalRefInput): Promise<ExternalRefRecord>;
  /** Where these foods were filled in from, in the order of the foods asked. */
  externalRefs(context: RequestContext, input: GetFoodsInput): Promise<ExternalRefRecord[]>;

  /**
   * B15: the other product that creating or changing `id` to these values would be refused for (`product_exists`), or null:
   * also when an edit leaves name, brand, size and measure as they are.
   */
  findSameProduct(context: RequestContext, input: FindSameProductInput): Promise<FoodView | null>;
  /** B15: the foods whose name has the same words as `name`, ignoring case, accents and word order. */
  /** C2a: the products a new one is like. */
  likeProducts(context: RequestContext, input: LikeProductsInput): Promise<LikeProducts>;
  findDuplicates(context: RequestContext, input: FindDuplicatesInput): Promise<FoodView[]>;

  /** B6: the household's pick of which category wins a setting for a food. Repeating it changes nothing. */
  chooseInheritance(context: RequestContext, input: ChooseInheritanceInput): Promise<InheritanceChoiceRecord>;
  clearInheritance(context: RequestContext, input: ClearInheritanceInput): Promise<void>;
  /** The picks made for a food, by setting. */
  inheritanceChoices(context: RequestContext, input: FoodIdInput): Promise<InheritanceChoiceRecord[]>;

  /** B19: the asking person's own settings. */
  personSettings(context: RequestContext): Promise<PersonSettingsView>;
  /** Changes them, checked with `expected_updated_at`. Repeating it changes nothing. */
  updatePersonSettings(context: RequestContext, input: UpdatePersonSettingsInput): Promise<PersonSettingsView>;

  /** ERD section 12: the events after `after`, oldest first. */
  listEvents(context: RequestContext, input: ListEventsInput): Promise<CatalogEvent[]>;
}
