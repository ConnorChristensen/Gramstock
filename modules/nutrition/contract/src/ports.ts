// What nutrition asks of other modules, and nothing more (ERD section 4: it needs catalog and identity). The host wires
// the real ones; nutrition never imports their code.
import type { Catalog } from "@gramstock/catalog-contract/api";
import type { Identity } from "@gramstock/identity-contract/api";

export type CatalogForNutrition = Pick<Catalog, "getFoods" | "listFoods">;
export type IdentityForNutrition = Pick<Identity, "listPeople" | "getHousehold">;
