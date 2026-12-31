// Stock's operations as other code sees them (ERD section 3): what callers send and get back, in the
// contract's own types. The module implements it (`createStock` in `src/`); the host and the UI call it.
// Every operation takes the request context; reads need `stock:read`,
// writes `stock:write`, and a call that reads the catalog also needs `catalog:read`.
import type { CookId, FoodId } from "@gramstock/shared/ids";
import type { ListEventsInput } from "@gramstock/shared/events";
import type { RequestContext } from "@gramstock/shared/request-context";
import type { StockEvent } from "./events.ts";
import type {
  AddPackagesInput,
  ApplyDeductionsInput,
  AvailableManyInput,
  AvailableOnInput,
  AvailableView,
  CookInput,
  DeductionPlan,
  ExpiryList,
  ExpiryListInput,
  FoodIdInput,
  HouseholdSettingsView,
  InStockProductsInput, LiveCooksInput,
  ListPackagesInput,
  PackageActionInput,
  PackageIdInput,
  PlanDeductionsInput,
  RecentScans,
  RecordUnknownScanInput,
  RemovePackageInput,
  SetPackageAmountInput,
  SetPackageDateInput,
  ScanInInput,
  ScanOutInput,
  SetFoodShelfLifeInput,
  CreateShelfLifeInput,
  MostPickedShelfLife,
  MostPickedShelfLifeInput,
  DeleteShelfLifeInput,
  ShelfLifeListItem,
  UpdateShelfLifeInput,
  SetNotStockedInput,
  ShelfLifeView,
  StockOn,
  UndoAddInput,
  UpdateHouseholdSettingsInput, BelowMinimum, KeepStockedInput, KeepStockedView, SetKeepStockedInput } from "./inputs.ts";
import type { StockError } from "./errors.ts";
import type { MovementRecord, PackageRecord, ShelfLifeRecord, ShortfallRecord } from "./records.ts";

export interface Stock {
  /** C2b: the named shelf lives, by name, each with the products that use it. */
  listShelfLives(context: RequestContext): Promise<ShelfLifeListItem[]>;
  /** C2: makes a named shelf life. No two share a name or values. Repeating it changes nothing. */
  createShelfLife(context: RequestContext, input: CreateShelfLifeInput): Promise<ShelfLifeRecord>;
  /** C2b: replaces its name and values, which applies to every product that uses it. Repeating it changes nothing. */
  updateShelfLife(context: RequestContext, input: UpdateShelfLifeInput): Promise<ShelfLifeRecord>;
  /** C2b: deletes it and gives its products what `replace` says. Repeating it changes nothing. */
  deleteShelfLife(context: RequestContext, input: DeleteShelfLifeInput): Promise<void>;
  /** C2: what one product picks. Refused with `shelf_life_changed_since_read` if that changed after `expected_updated_at`. Repeating it changes nothing. */
  setFoodShelfLife(context: RequestContext, input: SetFoodShelfLifeInput): Promise<ShelfLifeView>;
  /** E5a: gives a new dish the leftovers shelf life, making it if the household has none. Nothing for a dish with a pick, so it can be repeated. */
  setLeftoversShelfLife(context: RequestContext, input: FoodIdInput): Promise<void>;
  /** C1, C2: what a product picked, with the values its dates are worked out from. */
  /** C2a: what most of these products picked. */
  mostPickedShelfLife(context: RequestContext, input: MostPickedShelfLifeInput): Promise<MostPickedShelfLife>;
  effectiveShelfLife(context: RequestContext, input: FoodIdInput): Promise<ShelfLifeView>;

  /** C6, D14: the household's reminder time and printed date order; the defaults if never changed. */
  householdSettings(context: RequestContext): Promise<HouseholdSettingsView>;
  /** C4, D14: changes them, checked with `expected_updated_at`. Organisers only. */
  updateHouseholdSettings(context: RequestContext, input: UpdateHouseholdSettingsInput): Promise<HouseholdSettingsView>;

  /** B9a: marks a food as never kept in stock, or puts it back. Refused while the food has live packages. Repeating it changes nothing. */
  setNotStocked(context: RequestContext, input: SetNotStockedInput): Promise<void>;

  /** D1, C6: adds sealed packages of a product, with a date from the package or the default. Repeating it changes nothing. */
  addPackages(context: RequestContext, input: AddPackagesInput): Promise<PackageRecord[]>;
  /** D1, B3: scans a barcode in: adds one package of its product, of the product's size. */
  scanIn(context: RequestContext, input: ScanInInput): Promise<PackageRecord>;

  /** D5: opens a package; its date becomes the earlier of its date and today + the opened shelf life. */
  openPackage(context: RequestContext, input: PackageActionInput): Promise<PackageRecord>;
  /** D6: freezes a package; its date comes from the frozen shelf life. */
  freezePackage(context: RequestContext, input: PackageActionInput): Promise<PackageRecord>;
  /** D6: thaws a package; its date comes from the after-thawing shelf life. */
  thawPackage(context: RequestContext, input: PackageActionInput): Promise<PackageRecord>;

  /** D18: sets the amount left in a package by hand. Less than a full sealed package opens it. */
  setPackageAmount(context: RequestContext, input: SetPackageAmountInput): Promise<PackageRecord>;
  /** D18: sets a package's date by hand. */
  setPackageDate(context: RequestContext, input: SetPackageDateInput): Promise<PackageRecord>;

  /** D8, D9: takes one package out, used up or binned, whatever amount is left on it. */
  removePackage(context: RequestContext, input: RemovePackageInput): Promise<PackageRecord>;
  /** D8, D9, D10: takes out the package the deductions would draw from next, whatever amount is left on it. */
  scanOut(context: RequestContext, input: ScanOutInput): Promise<PackageRecord>;

  /** D16: takes back a package added by mistake. Refused once anything else has happened to it. */
  undoAdd(context: RequestContext, input: UndoAddInput): Promise<PackageRecord>;
  /** D16: notes an unknown barcode that was scanned in. Repeating it changes nothing. */
  recordUnknownScan(context: RequestContext, input: RecordUnknownScanInput): Promise<void>;
  /** D16: what was scanned in during the last hour, newest first. */
  recentScans(context: RequestContext): Promise<RecentScans>;

  /** B9: a category's minimum in stock; both fields null if it has none. */
  keepStocked(context: RequestContext, input: KeepStockedInput): Promise<KeepStockedView>;
  /** B9: sets or takes away a minimum. Refused for a product, and for a food that is never stocked (B9a). */
  setKeepStocked(context: RequestContext, input: SetKeepStockedInput): Promise<KeepStockedView>;
  /** Interface `below_minimum` of the D ERD: the categories with less than their minimum (G3). */
  belowMinimum(context: RequestContext): Promise<BelowMinimum[]>;

  /** D13: packages in the order deductions draw from them (probably empty first, then opened, then soonest date, frozen last). */
  listPackages(context: RequestContext, input: ListPackagesInput): Promise<PackageRecord[]>;
  /** D15: a package's history, oldest first. */
  listMovements(context: RequestContext, input: PackageIdInput): Promise<MovementRecord[]>;

  /** D4, B9a: what a product or category has in stock, or `not_stocked`. Interface `available` of the D ERD. */
  available(context: RequestContext, input: FoodIdInput): Promise<AvailableView>;
  /** `available` for several foods, read at one moment: each once, in the order asked. */
  availableMany(context: RequestContext, input: AvailableManyInput): Promise<AvailableView[]>;
  /** F14: what there is of several foods, package by package, judged against a day to come. */
  availableOn(context: RequestContext, input: AvailableOnInput): Promise<StockOn>;
  /** Interface `in_stock_products` of the D ERD: those of `among` with a live, non-empty package. */
  inStockProducts(context: RequestContext, input: InStockProductsInput): Promise<FoodId[]>;
  /** E4: those of `among` with a package of their leftovers that still has something in it. No HTTP route. */
  liveCooks(context: RequestContext, input: LiveCooksInput): Promise<CookId[]>;
  /** C1, D14: what is overdue, expired or about to be, with the household's today. */
  expiryList(context: RequestContext, input: ExpiryListInput): Promise<ExpiryList>;

  /** F8, D7: a dry run of a cook's deductions: what would be taken from which package, and what is short. */
  planDeductions(context: RequestContext, input: PlanDeductionsInput): Promise<DeductionPlan>;
  /** F8, D7, D11: takes the amounts, opening sealed packages left with some in, and records shortfalls. Once per `cook_id`: the same again changes nothing. */
  applyDeductions(context: RequestContext, input: ApplyDeductionsInput): Promise<PackageRecord[]>;
  /** F8a: puts back what the cook took and removes its leftovers, or refuses with the reason. Repeating it changes nothing. */
  undoCook(context: RequestContext, input: CookInput): Promise<void>;
  /** F8a: why this cook can't be undone, or null if it can. Writes nothing. */
  checkUndoCook(context: RequestContext, input: CookInput): Promise<StockError | null>;
  /** D11: the unresolved shortfalls: the foods to check. */
  listShortfalls(context: RequestContext): Promise<ShortfallRecord[]>;

  /** ERD section 12: the events after `after`, oldest first. */
  listEvents(context: RequestContext, input: ListEventsInput): Promise<StockEvent[]>;
}
