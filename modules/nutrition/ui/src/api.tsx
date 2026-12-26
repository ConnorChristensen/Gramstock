"use client";
// How the nutrition screens reach the API: a shell provides typed query utilities made from the contract, so these
// screens never know the host's address or how a request is sent.
import type { ContractRouterClient } from "@orpc/contract";
import type { RouterUtils } from "@orpc/tanstack-query";
import { createContext, useContext, type ReactNode } from "react";
import type { catalogContract } from "@gramstock/catalog-contract/routes";
import type { nutritionContract } from "@gramstock/nutrition-contract/routes";

export interface NutritionApi {
  readonly nutrition: RouterUtils<ContractRouterClient<typeof nutritionContract>>;
  /** For the names of the foods a figure is about. */
  readonly catalog: RouterUtils<ContractRouterClient<typeof catalogContract>>;
}

const NutritionApiContext = createContext<NutritionApi | null>(null);

export function NutritionApiProvider(props: { api: NutritionApi; children: ReactNode }) {
  return <NutritionApiContext value={props.api}>{props.children}</NutritionApiContext>;
}

export function useNutritionApi(): NutritionApi {
  const api = useContext(NutritionApiContext);
  if (api === null) {
    throw new Error("useNutritionApi needs a NutritionApiProvider above it");
  }
  return api;
}
