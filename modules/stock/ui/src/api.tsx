"use client";
// How the stock screens reach the APIs: the web app (or any other shell) provides typed query utilities made from
// the contracts, so these screens never know the host's address or how a request is sent.
import type { ContractRouterClient } from "@orpc/contract";
import type { RouterUtils } from "@orpc/tanstack-query";
import { createContext, useContext, type ReactNode } from "react";
import type { catalogContract } from "@gramstock/catalog-contract/routes";
import type { stockContract } from "@gramstock/stock-contract/routes";
import type { ScanMode, ScannerAddress, ScannerState } from "@gramstock/shared/scanner";

/** The host's phone scanner (D17). */
export interface ScannerApi {
  readonly state: () => Promise<ScannerState>;
  readonly setMode: (mode: ScanMode) => Promise<ScannerState>;
  /** A waiting scan-in was added or skipped. */
  readonly dismiss: (id: string) => Promise<ScannerState>;
  readonly address: () => Promise<ScannerAddress>;
  /** Makes a new scanner address and returns it, the only time it is told. */
  readonly newAddress: () => Promise<string>;
}

export interface StockApi {
  readonly stock: RouterUtils<ContractRouterClient<typeof stockContract>>;
  readonly catalog: RouterUtils<ContractRouterClient<typeof catalogContract>>;
  readonly scanner: ScannerApi;
}

const StockApiContext = createContext<StockApi | null>(null);

export function StockApiProvider(props: { api: StockApi; children: ReactNode }) {
  return <StockApiContext value={props.api}>{props.children}</StockApiContext>;
}

export function useStockApi(): StockApi {
  const api = useContext(StockApiContext);
  if (api === null) {
    throw new Error("useStockApi needs a StockApiProvider above it");
  }
  return api;
}
