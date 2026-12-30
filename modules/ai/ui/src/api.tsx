"use client";
// How the AI screens reach the APIs: a shell provides typed query utilities made from the contracts.
import type { ContractRouterClient } from "@orpc/contract";
import type { RouterUtils } from "@orpc/tanstack-query";
import { createContext, useContext, type ReactNode } from "react";
import type { aiContract } from "@gramstock/ai-contract/routes";
import type { identityContract } from "@gramstock/identity-contract/routes";

export interface AiApi {
  readonly ai: RouterUtils<ContractRouterClient<typeof aiContract>>;
  readonly identity: RouterUtils<ContractRouterClient<typeof identityContract>>;
}

const AiApiContext = createContext<AiApi | null>(null);

export function AiApiProvider(props: { api: AiApi; children: ReactNode }) {
  return <AiApiContext value={props.api}>{props.children}</AiApiContext>;
}

export function useAiApi(): AiApi {
  const api = useContext(AiApiContext);
  if (api === null) {
    throw new Error("useAiApi needs an AiApiProvider above it");
  }
  return api;
}
