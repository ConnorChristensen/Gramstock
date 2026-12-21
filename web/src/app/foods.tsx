"use client";
import { useQuery } from "@tanstack/react-query";
import { catalogClient } from "../api/catalog.ts";

export function Foods() {
  const { queries } = catalogClient(() => `${window.location.origin}/api`);
  const foods = useQuery(queries.browse.queryOptions({ input: {} }));
  return <p>{foods.data === undefined ? "…" : String(foods.data.length)}</p>;
}
