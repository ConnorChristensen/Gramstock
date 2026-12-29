"use client";
// How the food form reaches the APIs: the web app (or any other shell) provides typed query utilities made from the contracts, so
// the form never knows the host's address or how a request is sent. The stock API is optional (ERD section 4): without it the form
// leaves out what stock keeps (dates and shelf lives, "not stocked") and still creates and edits the food.
// So is the nutrition API: without it there are no nutrition boxes.
import type { ContractRouterClient } from "@orpc/contract";
import type { RouterUtils } from "@orpc/tanstack-query";
import { createContext, useContext, type ReactNode } from "react";
import type { catalogContract } from "@gramstock/catalog-contract/routes";
import type { nutritionContract } from "@gramstock/nutrition-contract/routes";
import type { stockContract } from "@gramstock/stock-contract/routes";
import type { FoodSearch } from "@gramstock/shared/food-lookup";

export interface CatalogApi {
  readonly catalog: RouterUtils<ContractRouterClient<typeof catalogContract>>;
  /** Null when the stock module is not installed. */
  readonly stock: RouterUtils<ContractRouterClient<typeof stockContract>> | null;
  /** Null when the nutrition module is not installed. */
  readonly nutrition: RouterUtils<ContractRouterClient<typeof nutritionContract>> | null;
  /** Searches USDA's foods by name for a loose product's nutrition (B4). Left out where the shell offers no search. */
  readonly foodSearch?: (text: string) => Promise<FoodSearch>;
}

const CatalogApiContext = createContext<CatalogApi | null>(null);

export function CatalogApiProvider(props: { api: CatalogApi; children: ReactNode }) {
  return <CatalogApiContext value={props.api}>{props.children}</CatalogApiContext>;
}

export function useCatalogApi(): CatalogApi {
  const api = useContext(CatalogApiContext);
  if (api === null) {
    throw new Error("useCatalogApi needs a CatalogApiProvider above it");
  }
  return api;
}
