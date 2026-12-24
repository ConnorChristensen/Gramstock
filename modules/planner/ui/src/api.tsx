"use client";
// How the planner screens reach the APIs: a shell provides typed query utilities made from the contracts. The
// planner needs identity for who eats and catalog for foods, and reads the recipes to plan one (ERD section 4).
import type { ContractRouterClient } from "@orpc/contract";
import type { RouterUtils } from "@orpc/tanstack-query";
import { createContext, useContext, type ReactNode } from "react";
import type { catalogContract } from "@gramstock/catalog-contract/routes";
import type { identityContract } from "@gramstock/identity-contract/routes";
import type { plannerContract } from "@gramstock/planner-contract/routes";
import type { recipesContract } from "@gramstock/recipes-contract/routes";

export interface PlannerApi {
  readonly planner: RouterUtils<ContractRouterClient<typeof plannerContract>>;
  readonly identity: RouterUtils<ContractRouterClient<typeof identityContract>>;
  readonly catalog: RouterUtils<ContractRouterClient<typeof catalogContract>>;
  readonly recipes: RouterUtils<ContractRouterClient<typeof recipesContract>>;
}

const PlannerApiContext = createContext<PlannerApi | null>(null);

export function PlannerApiProvider(props: { api: PlannerApi; children: ReactNode }) {
  return <PlannerApiContext value={props.api}>{props.children}</PlannerApiContext>;
}

export function usePlannerApi(): PlannerApi {
  const api = useContext(PlannerApiContext);
  if (api === null) {
    throw new Error("usePlannerApi needs a PlannerApiProvider above it");
  }
  return api;
}
