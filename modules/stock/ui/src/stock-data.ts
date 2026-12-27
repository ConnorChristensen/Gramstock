// What the stock screens read and do, shared by the stock view and by one food's stock shown elsewhere (`food-stock.tsx`).
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import type { Measure } from "@gramstock/shared/amounts/shared";
import type { FoodId, PackageId } from "@gramstock/shared/ids";
import { MovementId, newId } from "@gramstock/shared/ids";
import { useStockApi } from "./api.tsx";
import { errorMessage } from "./errors.ts";
import type { StockMessages } from "./messages.ts";
import type { Actions } from "./stock-display.ts";
import { buildItems, type Product, type Status, type Tree } from "./stock-model.ts";

/** Every package in stock with the foods and categories around it, and the queries they come from. */
export function useStockData() {
  const api = useStockApi();
  const packages = useQuery(api.stock.listPackages.queryOptions({ input: {} }));
  const expiry = useQuery(api.stock.expiryList.queryOptions({ input: { within_days: 7 } }));
  // One call for every product's details, however many there are: it answers for archived ones too.
  const productIds = useMemo(() => [...new Set((packages.data ?? []).map((row) => row.product_id))].sort(), [packages.data]);
  const foods = useQuery(api.catalog.getFoods.queryOptions({ input: { ids: productIds }, enabled: productIds.length > 0 }));
  // B8: what a category's total converts by.
  const densities = useQuery(api.catalog.densities.queryOptions({ input: { ids: productIds }, enabled: productIds.length > 0 }));
  const allFoods = useQuery(api.catalog.listFoods.queryOptions());
  const memberships = useQuery(api.catalog.listMemberships.queryOptions());

  const products = useMemo(() => {
    const map = new Map<FoodId, Product>();
    const applies = new Map((densities.data ?? []).map((view) => [view.food_id, view.kind === "own" || view.kind === "inherited" ? view.density : null]));
    for (const view of foods.data ?? []) {
      if (view.kind === "product") {
        map.set(view.food.id, { name: view.food.name, measure: view.food.measure, brand: view.product.brand, size: view.product.package_size, density: applies.get(view.food.id) });
      }
    }
    return map;
  }, [foods.data, densities.data]);

  const tree = useMemo<Tree>(() => {
    const names = new Map<FoodId, string>();
    const measures = new Map<FoodId, Measure>();
    for (const view of allFoods.data ?? []) {
      if (view.kind === "category") {
        names.set(view.food.id, view.food.name);
        measures.set(view.food.id, view.food.measure);
      }
    }
    const parents = new Map<FoodId, FoodId[]>();
    for (const edge of memberships.data ?? []) {
      if (names.has(edge.category_id) && names.has(edge.member_id)) {
        parents.set(edge.member_id, [...(parents.get(edge.member_id) ?? []), edge.category_id]);
      }
    }
    return { names, parents, measures };
  }, [allFoods.data, memberships.data]);

  const statuses = useMemo(() => {
    const map = new Map<PackageId, Status | null>();
    for (const item of expiry.data?.items ?? []) {
      map.set(item.package.id, item.status === "unknown_type" ? null : item.status);
    }
    return map;
  }, [expiry.data]);

  const items = useMemo(() => buildItems(packages.data ?? [], products, tree, memberships.data ?? []), [packages.data, products, tree, memberships.data]);

  const queries = [packages, foods, densities, allFoods, memberships];
  const loading = packages.data === undefined || allFoods.data === undefined || memberships.data === undefined || (productIds.length > 0 && (foods.data === undefined || densities.data === undefined));
  return { items, tree, statuses, today: expiry.data?.today ?? null, loading, empty: packages.data?.length === 0, failed: queries.filter((query) => query.isError) };
}

/** What can be done to a package, with what the last action did or why it was refused. */
export function useStockActions(t: StockMessages) {
  const api = useStockApi();
  const queryClient = useQueryClient();
  const [actionError, setActionError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const refresh = async () => {
    setActionError(null);
    await Promise.all([queryClient.invalidateQueries({ queryKey: api.stock.listPackages.key() }), queryClient.invalidateQueries({ queryKey: api.stock.expiryList.key() })]);
  };
  const onError = (error: unknown) => {
    setDone(null);
    setActionError(errorMessage(t, error));
  };
  const after = (message: string) => async () => {
    await refresh();
    setDone(message);
  };
  const open = useMutation(api.stock.openPackage.mutationOptions({ onSuccess: after(t("done_opened")), onError }));
  const freeze = useMutation(api.stock.freezePackage.mutationOptions({ onSuccess: after(t("done_frozen")), onError }));
  const thaw = useMutation(api.stock.thawPackage.mutationOptions({ onSuccess: after(t("done_thawed")), onError }));
  const remove = useMutation(api.stock.removePackage.mutationOptions({ onError }));
  const amountSet = useMutation(api.stock.setPackageAmount.mutationOptions({ onError }));
  const dateSet = useMutation(api.stock.setPackageDate.mutationOptions({ onError }));
  const busy = open.isPending || freeze.isPending || thaw.isPending || remove.isPending || amountSet.isPending || dateSet.isPending;
  const saved = (message: string, then: () => void) => () => {
    then();
    void after(message)();
  };
  const take = (id: PackageId, removedAs: "used_up" | "binned") => {
    remove.mutate({ movement_id: newId(MovementId), package_id: id, removed_as: removedAs }, { onSuccess: () => { void after(removedAs === "used_up" ? t("done_used_up") : t("done_binned"))(); } });
  };
  const actions: Actions = {
    busy,
    open: (id) => { open.mutate({ movement_id: newId(MovementId), package_id: id }); },
    freeze: (id) => { freeze.mutate({ movement_id: newId(MovementId), package_id: id }); },
    thaw: (id) => { thaw.mutate({ movement_id: newId(MovementId), package_id: id }); },
    usedUp: (id) => { take(id, "used_up"); },
    binned: (id) => { take(id, "binned"); },
    setAmount: (id, amount, onSaved) => { amountSet.mutate({ movement_id: newId(MovementId), package_id: id, amount }, { onSuccess: saved(t("done_amount"), onSaved) }); },
    setDate: (id, date, onSaved) => { dateSet.mutate({ movement_id: newId(MovementId), package_id: id, date }, { onSuccess: saved(t("done_date"), onSaved) }); },
  };

  /** Forgets what was said about an earlier action. */
  const reset = () => {
    setDone(null);
    setActionError(null);
  };
  return { actions, done, actionError, refresh, reset };
}
