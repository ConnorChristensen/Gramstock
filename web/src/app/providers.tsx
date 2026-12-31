"use client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { AiApiProvider } from "@gramstock/ai-ui/api";
import { CatalogApiProvider } from "@gramstock/catalog-ui/api";
import { IdentityApiProvider } from "@gramstock/identity-ui/api";
import { NutritionApiProvider } from "@gramstock/nutrition-ui/api";
import { PlannerApiProvider } from "@gramstock/planner-ui/api";
import { RecipesApiProvider } from "@gramstock/recipes-ui/api";
import { ShoppingApiProvider } from "@gramstock/shopping-ui/api";
import { StockApiProvider } from "@gramstock/stock-ui/api";
import { TodayApiProvider } from "@gramstock/today-ui/api";
import { createApi } from "../api/clients.ts";
import { LiveUpdates } from "../live/live-updates.tsx";
import { isOpenPage, signedOut } from "../session.ts";

export function Providers(props: { children: ReactNode }) {
  const [queryClient] = useState(() => new QueryClient({ defaultOptions: { queries: { staleTime: 5000 } } }));
  const [api] = useState(() => createApi(() => `${window.location.origin}/api`));
  const open = isOpenPage(usePathname());
  return (
    <QueryClientProvider client={queryClient}>
      <StockApiProvider api={api}>
        <CatalogApiProvider api={api}>
          <RecipesApiProvider api={api}>
            <IdentityApiProvider api={api}>
              <PlannerApiProvider api={api}>
                <NutritionApiProvider api={api}>
                  <TodayApiProvider api={api}>
                    <ShoppingApiProvider api={api}>
                      <AiApiProvider api={api}>
                        <LiveUpdates address="/api" off={open} signedOut={signedOut}>{props.children}</LiveUpdates>
                      </AiApiProvider>
                    </ShoppingApiProvider>
                  </TodayApiProvider>
                </NutritionApiProvider>
              </PlannerApiProvider>
            </IdentityApiProvider>
          </RecipesApiProvider>
        </CatalogApiProvider>
      </StockApiProvider>
    </QueryClientProvider>
  );
}
