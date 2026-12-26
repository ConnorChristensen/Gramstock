"use client";
// One food's stock, for a panel on another screen: the stock view's own details (D13) of that product, or of everything inside
// that category. The screen around it names the food and closes the panel.
import { useMemo, useState } from "react";
import { FoodId } from "@gramstock/shared/ids";
import { Alert, AlertDescription } from "@gramstock/ui/components/alert";
import { Button } from "@gramstock/ui/components/button";
import { Skeleton } from "@gramstock/ui/components/skeleton";
import { stockMessages, type Locale } from "./messages.ts";
import { useProductName } from "./product-name.ts";
import { useStockActions, useStockData } from "./stock-data.ts";
import { DetailsBody, DetailsHeader, detailsSummary, detailsTitle, type DetailsProps } from "./stock-details.tsx";
import { factsOf, isUnder, type Row } from "./stock-model.ts";

export function FoodStock(props: { locale: Locale; foodId: string }) {
  const { locale } = props;
  const t = useMemo(() => stockMessages(locale), [locale]);
  const nameOf = useProductName(locale);
  const { items, tree, statuses, today, loading, failed } = useStockData();
  const { actions, done, actionError, reset } = useStockActions(t);
  // A product reached from the category being shown.
  const [chosen, setChosen] = useState<FoodId | null>(null);
  const id = FoodId.parse(props.foodId);

  if (failed.length > 0) {
    return (
      <div className="flex flex-col items-start gap-2 p-4">
        <Alert variant="destructive">
          <AlertDescription>{t("load_failed")}</AlertDescription>
        </Alert>
        <Button type="button" variant="outline" className="max-md:h-11" onClick={() => { for (const query of failed) { void query.refetch(); } }}>{t("retry")}</Button>
      </div>
    );
  }
  if (loading) {
    return (
      <div role="status" className="flex flex-col gap-2 p-4">
        <span className="sr-only">{t("loading")}</span>
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  const name = tree.names.get(id);
  const inside = name === undefined ? [] : items.filter((item) => isUnder(item, id, tree));
  const category: Row | null = inside.length === 0 ? null : { key: id, categoryId: id, name: name ?? "", items: inside, facts: factsOf(inside, statuses, tree.measures?.get(id)), partial: false };
  const product = items.find((item) => item.id === (category === null ? id : chosen)) ?? null;
  const select = (next: FoodId | null) => {
    setChosen(next);
    reset();
  };
  const error = actionError === null ? null : (
    <Alert variant="destructive">
      <AlertDescription>{actionError}</AlertDescription>
    </Alert>
  );
  const details: DetailsProps = {
    t,
    locale,
    today,
    statuses,
    categoryNames: tree.names,
    actions,
    byProduct: false,
    nameOf,
    category,
    product,
    onChooseProduct: select,
    onBack: () => { select(null); },
    done,
    error,
    // The panel is already on this food, with the way to its form beside this.
    noLinkTo: id,
  };

  if (category === null && product === null) {
    // What was done stays in sight when it used up the last package.
    return (
      <div className="flex flex-col gap-2 p-4">
        {done === null ? null : <p role="status" className="text-muted-foreground">{done}</p>}
        {error}
        <p className="text-muted-foreground">{t("food_none_in_stock")}</p>
      </div>
    );
  }
  // A product reached from the category needs its name; the food the panel is on has it above.
  const drilled = category !== null && product !== null;
  return (
    <div className="flex flex-col">
      <DetailsHeader {...details} title={drilled ? <h3 className="text-base font-medium"><bdi>{detailsTitle(details)}</bdi></h3> : null} description={<p className="text-muted-foreground">{detailsSummary(details)}</p>} onClose={null} />
      <DetailsBody {...details} />
    </div>
  );
}
