"use client";
// The details of one food: how much there is and each of its packages (frozen or not) with its marks, what its date means
// and how far away it is, and its actions (open, freeze or thaw, used up, binned). Shown in a panel beside the list on a wide
// screen and in a modal on a small one; this is the content of both.
import { useQuery } from "@tanstack/react-query";
import type { PackageId } from "@gramstock/shared/ids";
import { Badge } from "@gramstock/ui/components/badge";
import { Button } from "@gramstock/ui/components/button";
import { useStockApi } from "./api.tsx";
import { formatAmount } from "./format.ts";
import type { Locale, StockMessages } from "./messages.ts";
import { dateText, statusText, TEXT_TONE, type Actions, type DateType } from "./stock-display.ts";
import { daysBetween, sum, type PackageRow, type Product, type Status } from "./stock-model.ts";

export interface DetailsProps {
  readonly t: StockMessages;
  readonly locale: Locale;
  readonly today: string | null;
  readonly foodId: PackageRow["product_id"];
  readonly product: Product;
  /** Every package of the food, frozen or not, in the order deductions draw from them. */
  readonly packages: readonly PackageRow[];
  readonly statuses: ReadonlyMap<PackageId, Status | null>;
  readonly actions: Actions;
}

export function FoodDetails(props: DetailsProps) {
  const { t, locale, product, packages } = props;
  const api = useStockApi();
  // What the date means is looked up for the food being shown, not for every food in the list.
  const shelfLife = useQuery(api.stock.effectiveShelfLife.queryOptions({ input: { food_id: props.foodId } }));
  const type = shelfLife.data?.date_type;
  const dateType: DateType = type !== undefined && "value" in type ? type.value : null;
  const counted = packages.filter((pack) => pack.remaining > 0);
  const opened = counted.filter((pack) => pack.opened_at !== null).length;
  return (
    <div className="flex flex-col gap-3">
      <a href={`/foods/${props.foodId}`} className="text-sm underline">{t("edit_food_link")}</a>
      <p className="text-sm text-muted-foreground">
        {counted.length === 0
          ? t("package_probably_empty")
          : t("details_summary", { amount: formatAmount(sum(counted.map((pack) => pack.remaining)), product.measure, locale), count: counted.length })}
        {opened > 0 ? <span className="ms-2">{t("opened_count", { count: opened })}</span> : null}
      </p>
      <ul className="divide-y rounded-md border">
        {packages.map((pack) => (
          <li key={pack.id}>
            <PackageLine {...props} pack={pack} dateType={dateType} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function PackageLine(props: DetailsProps & { pack: PackageRow; dateType: DateType }) {
  const { pack, product, t, locale, actions } = props;
  const { measure, name } = product;
  const status = props.statuses.get(pack.id) ?? null;
  const amount = pack.remaining === pack.size ? formatAmount(pack.size, measure, locale) : t("package_remaining", { remaining: formatAmount(pack.remaining, measure, locale), size: formatAmount(pack.size, measure, locale) });
  const relative = props.today !== null && pack.date !== null ? new Intl.RelativeTimeFormat(locale, { numeric: "auto" }).format(daysBetween(props.today, pack.date), "day") : null;
  return (
    <div className="flex flex-col gap-2 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium tabular-nums">{amount}</span>
        <Badge variant="secondary">{pack.opened_at === null ? t("package_sealed") : t("package_opened")}</Badge>
        {pack.frozen ? <Badge variant="secondary">{t("package_frozen")}</Badge> : null}
        {pack.remaining === 0 ? <Badge variant="outline">{t("package_probably_empty")}</Badge> : null}
        {status === null ? null : <Badge variant={status === "expired" ? "destructive" : "outline"} className={status === "expired" ? "" : TEXT_TONE[status]}>{statusText(t, status)}</Badge>}
      </div>
      <p className="text-sm text-muted-foreground">
        {dateText(t, pack.date, props.dateType, locale)}
        {relative === null ? null : <span className="ms-2">{relative}</span>}
      </p>
      <div className="flex flex-wrap gap-2">
        {pack.opened_at === null ? <Button type="button" size="sm" variant="outline" className="h-9" disabled={actions.busy} aria-label={t("action_label_open", { name })} onClick={() => { actions.open(pack.id); }}>{t("action_open")}</Button> : null}
        {pack.frozen ? (
          <Button type="button" size="sm" variant="outline" className="h-9" disabled={actions.busy} aria-label={t("action_label_thaw", { name })} onClick={() => { actions.thaw(pack.id); }}>{t("action_thaw")}</Button>
        ) : (
          <Button type="button" size="sm" variant="outline" className="h-9" disabled={actions.busy} aria-label={t("action_label_freeze", { name })} onClick={() => { actions.freeze(pack.id); }}>{t("action_freeze")}</Button>
        )}
        <Button type="button" size="sm" variant="outline" className="h-9" disabled={actions.busy} aria-label={t("action_label_used_up", { name })} onClick={() => { actions.usedUp(pack.id); }}>{t("action_used_up")}</Button>
        <Button type="button" size="sm" variant="ghost" className="h-9" disabled={actions.busy} aria-label={t("action_label_binned", { name })} onClick={() => { actions.binned(pack.id); }}>{t("action_binned")}</Button>
      </div>
    </div>
  );
}
