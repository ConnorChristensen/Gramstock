"use client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { StockApiProvider } from "@gramstock/stock-ui/api";
import { createApi } from "../api/clients.ts";

export function Providers(props: { children: ReactNode }) {
  const [queryClient] = useState(() => new QueryClient({ defaultOptions: { queries: { staleTime: 5000 } } }));
  const [api] = useState(() => createApi(() => `${window.location.origin}/api`));
  return (
    <QueryClientProvider client={queryClient}>
      <StockApiProvider api={api}>{props.children}</StockApiProvider>
    </QueryClientProvider>
  );
}
