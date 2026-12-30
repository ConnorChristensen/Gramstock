"use client";
// How the shopping screen reaches the APIs: a shell provides typed query utilities made from the contracts, so the
// screen never knows the host's address or how a request is sent.
import type { ContractRouterClient } from "@orpc/contract";
import type { RouterUtils } from "@orpc/tanstack-query";
import { createContext, useContext, type ReactNode } from "react";
import type { catalogContract } from "@gramstock/catalog-contract/routes";
import type { shoppingContract } from "@gramstock/shopping-contract/routes";

export interface ShoppingApi {
  readonly shopping: RouterUtils<ContractRouterClient<typeof shoppingContract>>;
  readonly catalog: RouterUtils<ContractRouterClient<typeof catalogContract>>;
}

const ShoppingApiContext = createContext<ShoppingApi | null>(null);

export function ShoppingApiProvider(props: { api: ShoppingApi; children: ReactNode }) {
  return <ShoppingApiContext value={props.api}>{props.children}</ShoppingApiContext>;
}

export function useShoppingApi(): ShoppingApi {
  const api = useContext(ShoppingApiContext);
  if (api === null) {
    throw new Error("useShoppingApi needs a ShoppingApiProvider above it");
  }
  return api;
}
