// The catalog's HTTP API (ERD section 3): one oRPC contract, written before the code. The module
// implements it (`implement(catalogContract)` in `src/router.ts`), callers get a typed client from it, and
// the committed OpenAPI file is generated from it. Every procedure maps to `Catalog` in `api.ts`.
//
// Refusals: every refusal is a `CatalogError` (a code and typed parameters) in the error's `data`. Its
// HTTP status follows the kind of refusal, and its name is the status's: BAD_REQUEST (400) a field is
// wrong, FORBIDDEN (403) no permission, NOT_FOUND (404) no such food, CONFLICT (409) it clashes with what
// exists or changed since it was read, REFUSED (422) a rule says no.
import { oc } from "@orpc/contract";
import { z } from "zod";
import { ListEventsInput } from "@gramstock/shared/events";
import type { CatalogError } from "./errors.ts";
import { CatalogError as CatalogErrorSchema } from "./errors.ts";
import { CatalogEvent } from "./events.ts";
import {
  BarcodeInput,
  BrowseInput,
  ChooseInheritanceInput,
  ClearInheritanceInput,
  CreateFoodInput,
  FindDuplicatesInput,
  FindSameProductInput,
  LikeProducts,
  LikeProductsInput,
  FoodIdInput,
  GetFoodsInput,
  MembershipInput,
  PersonSettingsView,
  SaveDishInput,
  ReplaceBarcodeInput,
  SetBarcodeInput,
  SetExternalRefInput,
  UpdateFoodInput,
  UpdatePersonSettingsInput, LowestCategory } from "./inputs.ts";
import { ExternalRefRecord, InheritanceChoiceRecord, MembershipRecord } from "./records.ts";
import { AncestorWire, BarcodeMatchWire, BarcodeWire, DensityViewWire, FoodViewWire } from "./wire.ts";

/** The version of the catalog's API and events (semantic versioning; a breaking change needs a new major version). */
export const CATALOG_CONTRACT_VERSION = "0.18.0";

/** The named refusals of the HTTP API, each carrying a `CatalogError`. */
export const catalogRefusals = {
  BAD_REQUEST: { status: 400, data: CatalogErrorSchema },
  FORBIDDEN: { status: 403, data: CatalogErrorSchema },
  NOT_FOUND: { status: 404, data: CatalogErrorSchema },
  CONFLICT: { status: 409, data: CatalogErrorSchema },
  REFUSED: { status: 422, data: CatalogErrorSchema },
} as const;

/** Which named refusal carries a `CatalogError`. A new code fails to compile until it is placed. */
export function refusalNameOf(error: CatalogError): keyof typeof catalogRefusals {
  switch (error.code) {
    case "invalid_input":
    case "invalid_amount":
      return "BAD_REQUEST";
    case "permission_denied":
      return "FORBIDDEN";
    case "food_not_found":
      return "NOT_FOUND";
    case "id_in_use":
    case "barcode_taken":
    case "product_exists":
    case "changed_since_read":
    case "food_archived":
    case "settings_changed_since_read":
      return "CONFLICT";
    case "not_a_category":
    case "not_a_product":
    case "food_is_dish":
    case "food_is_special":
    case "not_a_dish":
    case "membership_loop":
    case "loose_product_has_no_brand":
    case "not_an_ancestor":
      return "REFUSED";
  }
}

/** What an operation with nothing to return answers: JSON `null`. (`z.void()` has no JSON form, and OpenAPI would show it as an impossible schema.) */
export const Done = z.null();

const procedure = oc.errors(catalogRefusals);
const tags = ["catalog"];

export const catalogContract = {
  createFood: procedure
    .route({ method: "POST", path: "/foods", tags, summary: "Create a product or category (B1, B16, B17). Repeat-safe: the caller chooses the ID." })
    .input(CreateFoodInput)
    .output(FoodViewWire),
  getFood: procedure.route({ method: "GET", path: "/foods/{id}", tags, summary: "Read a food, archived or not." }).input(FoodIdInput).output(FoodViewWire),
  getFoods: procedure
    .route({ method: "POST", path: "/foods/lookup", tags, summary: "Read several foods in one call, archived or not, in the order asked; an unknown ID is left out. A read, sent as POST because the list of IDs can be long (B10, D13)." })
    .input(GetFoodsInput)
    .output(z.array(FoodViewWire)),
  densities: procedure
    .route({ method: "POST", path: "/foods/densities", tags, summary: "The density that applies to each food, its own or a category's (B6, B8). A read, sent as POST because the list of IDs can be long." })
    .input(GetFoodsInput)
    .output(z.array(DensityViewWire)),
  listFoods: procedure
    .route({ method: "GET", path: "/foods", tags, summary: "Every food that is not archived, products and categories, by name (B10, D1): what a screen searches when someone picks a food." })
    .output(z.array(FoodViewWire)),
  listLowestCategories: procedure
    .route({ method: "GET", path: "/categories/lowest", tags, summary: "The categories with no other category inside them, without the special ones, by name (K6)." })
    .output(z.array(LowestCategory)),
  updateFood: procedure
    .route({ method: "PATCH", path: "/foods/{id}", tags, summary: "Edit what was typed. Refused with changed_since_read if the food changed after expected_updated_at." })
    .input(UpdateFoodInput)
    .output(FoodViewWire),
  archiveFood: procedure.route({ method: "POST", path: "/foods/{id}/archive", tags, summary: "Archive a food (ERD rule 6.3). Repeat-safe." }).input(FoodIdInput).output(FoodViewWire),

  saveDish: procedure
    .route({ method: "PUT", path: "/dishes/{id}", tags, summary: "For the recipes module: make or rename a recipe's dish (E1). Repeat-safe." })
    .input(SaveDishInput)
    .output(FoodViewWire),
  archiveDish: procedure
    .route({ method: "POST", path: "/dishes/{id}/archive", tags, summary: "For the recipes module: archive a recipe's dish with its recipe. Repeat-safe." })
    .input(FoodIdInput)
    .output(FoodViewWire),

  addMembership: procedure
    .route({ method: "PUT", path: "/categories/{category_id}/members/{member_id}", tags, summary: "Put a food inside a category (B2). Refused if it would make a loop. Repeat-safe." })
    .input(MembershipInput)
    .output(MembershipRecord),
  removeMembership: procedure
    .route({ method: "DELETE", path: "/categories/{category_id}/members/{member_id}", tags, summary: "Take a food out of a category. Repeat-safe." })
    .input(MembershipInput)
    .output(Done),
  listMemberships: procedure
    .route({ method: "GET", path: "/memberships", tags, summary: "Every membership edge between foods that are not archived (D13): the household's category graph in one call." })
    .output(z.array(MembershipRecord)),
  ancestors: procedure
    .route({ method: "GET", path: "/foods/{id}/ancestors", tags, summary: "Every category above a food, with its distance (the input of the inheritance rule, ERD section 7)." })
    .input(FoodIdInput)
    .output(z.array(AncestorWire)),
  descendants: procedure
    .route({ method: "GET", path: "/categories/{id}/descendants", tags, summary: "Every food inside a category at any depth, each once (B2, D4)." })
    .input(FoodIdInput)
    .output(z.array(FoodViewWire)),
  parents: procedure
    .route({ method: "GET", path: "/foods/{id}/parents", tags, summary: "The categories a food is directly in (B10)." })
    .input(FoodIdInput)
    .output(z.array(FoodViewWire)),
  browse: procedure
    .route({ method: "GET", path: "/browse", tags, summary: "What is inside one category, or the top level when category_id is left out (B10)." })
    .input(BrowseInput)
    .output(z.array(FoodViewWire)),

  setBarcode: procedure
    .route({ method: "PUT", path: "/barcodes/{barcode}", tags, summary: "Give a product a barcode (B3): 8 to 14 digits. Repeat-safe." })
    .input(SetBarcodeInput)
    .output(BarcodeWire),
  replaceBarcode: procedure
    .route({ method: "PUT", path: "/barcodes/{barcode}/replacement", tags, summary: "Put another barcode where one of a product's was (B3). Repeat-safe." })
    .input(ReplaceBarcodeInput)
    .output(BarcodeWire),
  removeBarcode: procedure.route({ method: "DELETE", path: "/barcodes/{barcode}", tags, summary: "Remove a barcode. Repeat-safe." }).input(BarcodeInput).output(Done),
  findByBarcode: procedure
    .route({ method: "GET", path: "/barcodes/{barcode}", tags, summary: "The product a scanned barcode belongs to, or null." })
    .input(BarcodeInput)
    .output(BarcodeMatchWire.nullable()),
  listBarcodes: procedure.route({ method: "GET", path: "/foods/{id}/barcodes", tags, summary: "A product's barcodes, the one added first first." }).input(FoodIdInput).output(z.array(BarcodeWire)),
  listAllBarcodes: procedure.route({ method: "GET", path: "/barcodes", tags, summary: "Every barcode, so a screen knows which products have one (D3)." }).output(z.array(BarcodeWire)),

  setExternalRef: procedure
    .route({ method: "PUT", path: "/foods/{food_id}/external-refs/{source}/{external_id}", tags, summary: "Record where a food was filled in from (B13). Repeat-safe." })
    .input(SetExternalRefInput)
    .output(ExternalRefRecord),
  externalRefs: procedure
    .route({ method: "POST", path: "/foods/external-refs", tags, summary: "Where each food was filled in from. A read, sent as POST because the list of IDs can be long." })
    .input(GetFoodsInput)
    .output(z.array(ExternalRefRecord)),

  findSameProduct: procedure
    .route({ method: "POST", path: "/products/same", tags, summary: "The product that saving these values would be refused for, or null (B15)." })
    .input(FindSameProductInput)
    .output(FoodViewWire.nullable()),
  likeProducts: procedure
    .route({ method: "POST", path: "/products/like", tags, summary: "The products a new one is like, to suggest its shelf life (C2a). A read, sent as POST because the lists can be long." })
    .input(LikeProductsInput)
    .output(LikeProducts),
  findDuplicates: procedure
    .route({ method: "GET", path: "/duplicates", tags, summary: "Foods whose name has the same words, ignoring case, accents and word order (B15)." })
    .input(FindDuplicatesInput)
    .output(z.array(FoodViewWire)),

  chooseInheritance: procedure
    .route({ method: "PUT", path: "/foods/{food_id}/inheritance/{setting_key}", tags, summary: "Pick which category wins a setting when categories disagree (B6). Repeat-safe." })
    .input(ChooseInheritanceInput)
    .output(InheritanceChoiceRecord),
  clearInheritance: procedure
    .route({ method: "DELETE", path: "/foods/{food_id}/inheritance/{setting_key}", tags, summary: "Clear that pick. Repeat-safe." })
    .input(ClearInheritanceInput)
    .output(Done),
  inheritanceChoices: procedure
    .route({ method: "GET", path: "/foods/{id}/inheritance", tags, summary: "The picks made for a food, by setting." })
    .input(FoodIdInput)
    .output(z.array(InheritanceChoiceRecord)),

  personSettings: procedure.route({ method: "GET", path: "/settings", tags, summary: "The asking person's own settings (B19)." }).output(PersonSettingsView),
  updatePersonSettings: procedure
    .route({ method: "PUT", path: "/settings", tags, summary: "Change them, checked with expected_updated_at. Repeat-safe." })
    .input(UpdatePersonSettingsInput)
    .output(PersonSettingsView),

  listEvents: procedure
    .route({ method: "GET", path: "/events", tags, summary: "The events after one, oldest first (ERD section 12)." })
    .input(ListEventsInput)
    .output(z.array(CatalogEvent)),
};
