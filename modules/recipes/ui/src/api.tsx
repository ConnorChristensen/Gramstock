"use client";
// How the recipe screens reach the APIs: the web app (or any other shell) provides typed query utilities made from the contracts.
// Recipes needs the catalog (ERD section 4), which the screens read for the foods of the ingredients.
import type { ContractRouterClient } from "@orpc/contract";
import type { RouterUtils } from "@orpc/tanstack-query";
import { createContext, useContext, type ReactNode } from "react";
import type { catalogContract } from "@gramstock/catalog-contract/routes";
import type { recipesContract } from "@gramstock/recipes-contract/routes";

export interface RecipesApi {
  readonly recipes: RouterUtils<ContractRouterClient<typeof recipesContract>>;
  readonly catalog: RouterUtils<ContractRouterClient<typeof catalogContract>>;
}

const RecipesApiContext = createContext<RecipesApi | null>(null);

export function RecipesApiProvider(props: { api: RecipesApi; children: ReactNode }) {
  return <RecipesApiContext value={props.api}>{props.children}</RecipesApiContext>;
}

export function useRecipesApi(): RecipesApi {
  const api = useContext(RecipesApiContext);
  if (api === null) {
    throw new Error("useRecipesApi needs a RecipesApiProvider above it");
  }
  return api;
}
