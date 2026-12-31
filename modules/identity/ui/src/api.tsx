"use client";
// How the identity screens reach the API: a shell provides typed query utilities made from the contract, so these
// screens never know the host's address or how a request is sent.
import type { ContractRouterClient } from "@orpc/contract";
import type { RouterUtils } from "@orpc/tanstack-query";
import { createContext, useContext, type ReactNode } from "react";
import type { identityContract } from "@gramstock/identity-contract/routes";
import type { AuthApi } from "./auth-api.ts";

export interface IdentityApi {
  readonly identity: RouterUtils<ContractRouterClient<typeof identityContract>>;
  readonly auth: AuthApi;
}

const IdentityApiContext = createContext<IdentityApi | null>(null);

export function IdentityApiProvider(props: { api: IdentityApi; children: ReactNode }) {
  return <IdentityApiContext value={props.api}>{props.children}</IdentityApiContext>;
}

export function useIdentityApi(): IdentityApi {
  const api = useContext(IdentityApiContext);
  if (api === null) {
    throw new Error("useIdentityApi needs an IdentityApiProvider above it");
  }
  return api;
}

export function useAuthApi(): AuthApi {
  return useIdentityApi().auth;
}
