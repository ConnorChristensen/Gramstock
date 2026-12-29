"use client";
// How the Home screen reaches the API: a shell provides typed query utilities made from the contract, so this
// screen never knows the host's address or how a request is sent.
import type { ContractRouterClient } from "@orpc/contract";
import type { RouterUtils } from "@orpc/tanstack-query";
import { createContext, useContext, type ReactNode } from "react";
import type { identityContract } from "@gramstock/identity-contract/routes";

export interface TodayApi {
  readonly identity: RouterUtils<ContractRouterClient<typeof identityContract>>;
}

const TodayApiContext = createContext<TodayApi | null>(null);

export function TodayApiProvider(props: { api: TodayApi; children: ReactNode }) {
  return <TodayApiContext value={props.api}>{props.children}</TodayApiContext>;
}

export function useTodayApi(): TodayApi {
  const api = useContext(TodayApiContext);
  if (api === null) {
    throw new Error("useTodayApi needs a TodayApiProvider above it");
  }
  return api;
}
