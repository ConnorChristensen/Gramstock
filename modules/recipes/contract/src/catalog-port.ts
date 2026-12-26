// What recipes needs from the catalog, and nothing more (ERD section 4: recipes needs catalog). It is part of the
// catalog's contract interface, so the host can wire the real catalog (or a client for it). Recipes never
// imports the catalog's code.
import type { Catalog } from "@gramstock/catalog-contract/api";

export type CatalogForRecipes = Pick<Catalog, "getFoods" | "listFoods" | "descendants" | "saveDish" | "archiveDish">;
