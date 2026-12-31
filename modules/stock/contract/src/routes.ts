// Stock's HTTP API (ERD section 3): one oRPC contract, written before the code. The module implements it
// (`implement(stockContract)` in `src/router.ts`), callers get a typed client from it, and the committed
// OpenAPI file is generated from it. Every procedure maps to `Stock` in `api.ts`.
//
// Refusals: every refusal is a `StockError` (a code and typed parameters) in the error's `data`. Its HTTP
// status follows the kind of refusal, and its name is the status's: BAD_REQUEST (400) a field is wrong,
// FORBIDDEN (403) no permission, NOT_FOUND (404) no such food, package or barcode, CONFLICT (409) it
// clashes with what exists, with the package's state, or changed since it was read, REFUSED (422) a rule
// says no.
import { oc } from "@orpc/contract";
import { z } from "zod";
import { FoodId } from "@gramstock/shared/ids";
import { ListEventsInput } from "@gramstock/shared/events";
import type { StockError } from "./errors.ts";
import { StockError as StockErrorSchema } from "./errors.ts";
import { StockEvent } from "./events.ts";
import {
  AddPackagesInput,
  ApplyDeductionsInput,
  AvailableManyInput, AvailableOnInput,
  CookInput,
  ExpiryListInput,
  FoodIdInput,
  HouseholdSettingsView,
  InStockProductsInput,
  KeepStockedInput,
  SetKeepStockedInput,
  ListPackagesInput,
  PackageActionInput,
  PackageIdInput,
  PlanDeductionsInput,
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
  UndoAddInput,
  UpdateHouseholdSettingsInput,
} from "./inputs.ts";
import { ShelfLifeRecord } from "./records.ts";
import { AvailableWire, DeductionPlanWire, ExpiryListWire, MovementWire, PackageWire, RecentScansWire, ShortfallWire, StockOnWire, BelowMinimumWire, KeepStockedWire } from "./wire.ts";

/** The version of stock's API and events (semantic versioning; a breaking change needs a new major version). */
export const STOCK_CONTRACT_VERSION = "0.20.0";

/** The named refusals of the HTTP API, each carrying a `StockError`. */
export const stockRefusals = {
  BAD_REQUEST: { status: 400, data: StockErrorSchema },
  FORBIDDEN: { status: 403, data: StockErrorSchema },
  NOT_FOUND: { status: 404, data: StockErrorSchema },
  CONFLICT: { status: 409, data: StockErrorSchema },
  REFUSED: { status: 422, data: StockErrorSchema },
} as const;

/** Which named refusal carries a `StockError`. A new code fails to compile until it is placed. */
export function refusalNameOf(error: StockError): keyof typeof stockRefusals {
  switch (error.code) {
    case "invalid_input":
    case "invalid_amount":
      return "BAD_REQUEST";
    case "permission_denied":
    case "owner_only":
      return "FORBIDDEN";
    case "food_not_found":
    case "barcode_not_found":
    case "package_not_found":
    case "shelf_life_not_found":
      return "NOT_FOUND";
    case "food_archived":
    case "package_removed":
    case "package_already_open":
    case "package_already_frozen":
    case "package_not_frozen":
    case "package_id_in_use":
    case "package_changed_since_added":
    case "unknown_scan_id_in_use":
    case "movement_id_in_use":
    case "food_has_packages":
    case "shelf_life_changed_since_read":
    case "shelf_life_id_in_use":
    case "shelf_life_edited_since_read":
    case "shelf_life_name_taken":
    case "shelf_life_values_taken":
    case "shelf_life_in_use":
    case "settings_changed_since_read":
    case "keep_stocked_changed_since_read":
    case "food_kept_stocked":
    case "package_changed_since_read":
    case "package_past_date":
    case "cook_applied_differently":
    case "cook_package_removed":
    case "cook_leftovers_touched":
      return "CONFLICT";
    case "not_a_product":
    case "not_a_category":
    case "food_not_stocked":
    case "shelf_life_without_length":
    case "date_required":
    case "food_does_not_expire":
    case "amount_exceeds_size":
    case "amount_required":
    case "amount_not_allowed":
    case "package_size_unknown":
    case "no_package_to_remove":
    case "deduction_exceeds_package":
      return "REFUSED";
  }
}

/** What an operation with nothing to return answers: JSON `null`. (`z.void()` has no JSON form, and OpenAPI would show it as an impossible schema.) */
export const Done = z.null();

const procedure = oc.errors(stockRefusals);
const tags = ["stock"];

export const stockContract = {
  listShelfLives: procedure
    .route({ method: "GET", path: "/shelf-lives", tags, summary: "The named shelf lives, each with the products that use it (C2b)." })
    .output(z.array(ShelfLifeListItem)),
  createShelfLife: procedure
    .route({ method: "POST", path: "/shelf-lives", tags, summary: "Make a named shelf life. No two share a name or values (C2). Repeat-safe." })
    .input(CreateShelfLifeInput)
    .output(ShelfLifeRecord),
  updateShelfLife: procedure
    .route({ method: "PUT", path: "/shelf-lives/{id}", tags, summary: "Replace its name and values, checked with expected_updated_at. Repeat-safe." })
    .input(UpdateShelfLifeInput)
    .output(ShelfLifeRecord),
  deleteShelfLife: procedure
    .route({ method: "POST", path: "/shelf-lives/{id}/delete", tags, summary: "Delete it, saying what its products use instead (C2b). Repeat-safe." })
    .input(DeleteShelfLifeInput)
    .output(Done),
  setFoodShelfLife: procedure
    .route({ method: "PUT", path: "/foods/{food_id}/shelf-life", tags, summary: "What one product picks: a shelf life, its own values, or asking each time (C2). Refused with shelf_life_changed_since_read. Repeat-safe." })
    .input(SetFoodShelfLifeInput)
    .output(ShelfLifeView),
  setLeftoversShelfLife: procedure
    .route({ method: "PUT", path: "/foods/{food_id}/shelf-life/leftovers", tags, summary: "Give a new dish the leftovers shelf life (E5a). Nothing for a dish with a pick. Repeat-safe." })
    .input(FoodIdInput)
    .output(Done),
  mostPickedShelfLife: procedure
    .route({ method: "POST", path: "/shelf-lives/most-picked", tags, summary: "The shelf life most of these products picked, to suggest one (C2a). A read, sent as POST because the list can be long." })
    .input(MostPickedShelfLifeInput)
    .output(MostPickedShelfLife),
  effectiveShelfLife: procedure
    .route({ method: "GET", path: "/foods/{food_id}/shelf-life", tags, summary: "What a product picked, with the values its dates are worked out from (C1, C2)." })
    .input(FoodIdInput)
    .output(ShelfLifeView),

  householdSettings: procedure.route({ method: "GET", path: "/settings", tags, summary: "The household's reminder time, printed date order and when expiring soon starts (C6, D14)." }).output(HouseholdSettingsView),
  updateHouseholdSettings: procedure
    .route({ method: "PUT", path: "/settings", tags, summary: "Change them, checked with expected_updated_at. Repeat-safe." })
    .input(UpdateHouseholdSettingsInput)
    .output(HouseholdSettingsView),
  setNotStocked: procedure
    .route({ method: "PUT", path: "/foods/{food_id}/not-stocked", tags, summary: "Mark a food as never kept in stock, or put it back (B9a). Repeat-safe." })
    .input(SetNotStockedInput)
    .output(Done),

  keepStocked: procedure
    .route({ method: "GET", path: "/foods/{food_id}/keep-stocked", tags, summary: "A category's minimum in stock, both fields null if it has none (B9)." })
    .input(KeepStockedInput)
    .output(KeepStockedWire),
  setKeepStocked: procedure
    .route({ method: "PUT", path: "/foods/{food_id}/keep-stocked", tags, summary: "Set a category's minimum in stock, or take it away with null. Refused with keep_stocked_changed_since_read. Repeat-safe." })
    .input(SetKeepStockedInput)
    .output(KeepStockedWire),
  belowMinimum: procedure.route({ method: "GET", path: "/below-minimum", tags, summary: "The categories with less than their minimum (G3)." }).output(z.array(BelowMinimumWire)),

  addPackages: procedure
    .route({ method: "POST", path: "/packages", tags, summary: "Add sealed packages of a product (D1, C6). The caller chooses the IDs, so sending it twice changes nothing." })
    .input(AddPackagesInput)
    .output(z.array(PackageWire)),
  scanIn: procedure
    .route({ method: "POST", path: "/scan-in", tags, summary: "Scan a barcode in: one package of the product's size (D1, B3). The caller chooses the ID." })
    .input(ScanInInput)
    .output(PackageWire),

  openPackage: procedure
    .route({ method: "POST", path: "/packages/{package_id}/open", tags, summary: "Open a package (D5). Repeat-safe by movement_id." })
    .input(PackageActionInput)
    .output(PackageWire),
  freezePackage: procedure
    .route({ method: "POST", path: "/packages/{package_id}/freeze", tags, summary: "Freeze a package (D6). Repeat-safe by movement_id." })
    .input(PackageActionInput)
    .output(PackageWire),
  thawPackage: procedure
    .route({ method: "POST", path: "/packages/{package_id}/thaw", tags, summary: "Thaw a package (D6). Repeat-safe by movement_id." })
    .input(PackageActionInput)
    .output(PackageWire),
  setPackageAmount: procedure
    .route({ method: "POST", path: "/packages/{package_id}/set-amount", tags, summary: "Set the amount left in a package by hand (D18). Repeat-safe by movement_id." })
    .input(SetPackageAmountInput)
    .output(PackageWire),
  setPackageDate: procedure
    .route({ method: "POST", path: "/packages/{package_id}/set-date", tags, summary: "Set a package's date by hand (D18). Repeat-safe by movement_id." })
    .input(SetPackageDateInput)
    .output(PackageWire),
  removePackage: procedure
    .route({ method: "POST", path: "/packages/{package_id}/remove", tags, summary: "Take one package out, used up or binned, whatever amount is left (D8, D9). Repeat-safe by movement_id." })
    .input(RemovePackageInput)
    .output(PackageWire),
  scanOut: procedure
    .route({ method: "POST", path: "/scan-out", tags, summary: "Take out the product's package that deductions would draw from next (D8, D9, D10). Repeat-safe by movement_id." })
    .input(ScanOutInput)
    .output(PackageWire),

  undoAdd: procedure
    .route({ method: "POST", path: "/packages/{package_id}/undo-add", tags, summary: "Take back a package added by mistake: neither used up nor binned (D16). Repeat-safe by movement_id." })
    .input(UndoAddInput)
    .output(PackageWire),
  recordUnknownScan: procedure
    .route({ method: "POST", path: "/unknown-scans", tags, summary: "Note an unknown barcode that was scanned in (D16). Repeat-safe by id." })
    .input(RecordUnknownScanInput)
    .output(Done),
  recentScans: procedure
    .route({ method: "GET", path: "/recent-scans", tags, summary: "Packages and unknown barcodes scanned in during the last hour, newest first (D16)." })
    .output(RecentScansWire),

  listPackages: procedure
    .route({ method: "GET", path: "/packages", tags, summary: "Packages in the order deductions draw from them: probably empty first, then opened, then soonest date, frozen last (D13)." })
    .input(ListPackagesInput)
    .output(z.array(PackageWire)),
  listMovements: procedure
    .route({ method: "GET", path: "/packages/{package_id}/movements", tags, summary: "A package's history, oldest first (D15)." })
    .input(PackageIdInput)
    .output(z.array(MovementWire)),

  available: procedure
    .route({ method: "GET", path: "/foods/{food_id}/available", tags, summary: "What a product or category has in stock, or not_stocked (D4, B9a)." })
    .input(FoodIdInput)
    .output(AvailableWire),
  availableMany: procedure
    .route({ method: "POST", path: "/availability", tags, summary: "The same for several foods at once, each once, in the order asked (D4, E8). A read, sent as POST because the list of IDs can be long." })
    .input(AvailableManyInput)
    .output(z.array(AvailableWire)),
  availableOn: procedure
    .route({ method: "POST", path: "/availability-on", tags, summary: "What there is of several foods, package by package in the order cooking takes them, judged against a day to come (F14). A read, sent as POST because the list of IDs can be long." })
    .input(AvailableOnInput)
    .output(StockOnWire),
  inStockProducts: procedure
    .route({ method: "POST", path: "/in-stock-products", tags, summary: "Which of the given products have a live, non-empty package. A read, sent as POST because the list of IDs can be long." })
    .input(InStockProductsInput)
    .output(z.array(FoodId)),
  expiryList: procedure
    .route({ method: "GET", path: "/expiring", tags, summary: "What is overdue, expired or about to be, with the household's today (C1, D14)." })
    .input(ExpiryListInput)
    .output(ExpiryListWire),

  planDeductions: procedure
    .route({ method: "POST", path: "/deductions/plan", tags, summary: "A dry run of a cook's deductions, in draw order, with shortfalls (F8, D7). A read, sent as POST because the list can be long." })
    .input(PlanDeductionsInput)
    .output(DeductionPlanWire),
  applyDeductions: procedure
    .route({ method: "POST", path: "/cooks/{cook_id}/deductions", tags, summary: "Take the amounts from the packages and record shortfalls (F8, D7, D11). Once per cook_id." })
    .input(ApplyDeductionsInput)
    .output(z.array(PackageWire)),
  undoCook: procedure
    .route({ method: "POST", path: "/cooks/{cook_id}/undo", tags, summary: "Put back what a cook took and remove its leftovers, or refuse with the reason (F8a). Repeat-safe." })
    .input(CookInput)
    .output(Done),
  checkUndoCook: procedure
    .route({ method: "GET", path: "/cooks/{cook_id}/undo", tags, summary: "Why this cook can't be undone, or null if it can (F8a)." })
    .input(CookInput)
    .output(StockErrorSchema.nullable()),
  listShortfalls: procedure
    .route({ method: "GET", path: "/shortfalls", tags, summary: "The unresolved shortfalls (D11)." })
    .output(z.array(ShortfallWire)),

  listEvents: procedure
    .route({ method: "GET", path: "/events", tags, summary: "The events after one, oldest first (ERD section 12)." })
    .input(ListEventsInput)
    .output(z.array(StockEvent)),
};
