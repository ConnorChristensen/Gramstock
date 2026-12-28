"use client";
// One row of a group (E12): a category, product or recipe with the amount of each food it allows. A category that holds
// categories folds open to ticks, under a heading for each of those that hold categories themselves.
import { ChevronDown, ChevronRight, X } from "lucide-react";
import { useId } from "react";
import type { FoodId } from "@gramstock/shared/ids";
import { Button } from "@gramstock/ui/components/button";
import { Input } from "@gramstock/ui/components/input";
import { IconButton } from "./editor-parts.tsx";
import { unitSymbol } from "./format.ts";
import type { RecipesMessages } from "./messages.ts";
import { isFoldable, rowUnits, treeOf, type Pantry, type Row } from "./template-model.ts";

const KIND_LABELS = { product: "kind_product", category: "kind_category", recipe: "kind_recipe" } as const;
const BOX = "size-4 shrink-0 accent-primary";

export function GroupRow(props: {
  t: RecipesMessages;
  locale: string;
  pantry: Pantry;
  row: Row;
  /** What the group is called, to say what a row is removed from. */
  who: string;
  /** Whether its ticks are shown. */
  open: boolean;
  onOpen: (open: boolean) => void;
  /** The amount takes the focus: the row was just added. */
  focus: boolean;
  invalid: boolean;
  onAmount: (amount: string) => void;
  onTick: (foods: readonly FoodId[], on: boolean) => void;
  onRemove: () => void;
}) {
  const { t, pantry, row, open } = props;
  const id = useId();
  const food = pantry.foods.get(row.foodId);
  const name = food?.label ?? "…";
  const labelOf = (other: FoodId) => pantry.foods.get(other)?.label ?? "…";
  const tree = treeOf(pantry, row.foodId);
  const foldable = isFoldable(pantry, row);
  const all = tree?.all ?? [];
  // Ticks the tree doesn't offer: moved away since, or now deeper than the ticks go.
  const others = row.ticked.filter((other) => !all.includes(other));
  const offered = [...all, ...others];
  const ticked = offered.filter((other) => row.ticked.includes(other));
  const kind = food === undefined ? "" : t(KIND_LABELS[food.kind]);
  const summary = (): string => {
    if (!foldable) {
      return kind;
    }
    const some = ticked.length === offered.length ? t("row_all", { kind }) : t("row_some", { kind, ticked: ticked.length, total: offered.length });
    const names = new Intl.ListFormat(props.locale, { type: "unit" }).format(ticked.map(labelOf));
    return open || ticked.length === 0 ? some : t("row_names", { summary: some, names });
  };
  const units = rowUnits(pantry, row);
  const tick = (other: FoodId) => (
    <li key={other}>
      <label className="flex min-h-11 items-center gap-2 md:min-h-8">
        <input type="checkbox" className={BOX} checked={row.ticked.includes(other)} onChange={(event) => { props.onTick([other], event.target.checked); }} />
        <span className="min-w-0 break-words">{labelOf(other)}</span>
      </label>
    </li>
  );
  const list = (foods: readonly FoodId[]) => <ul className="grid gap-x-4 sm:grid-cols-2">{foods.map(tick)}</ul>;
  return (
    <li className="rounded-lg border">
      <div className="flex items-center gap-2 py-1 ps-2 pe-1">
        {foldable ? (
          <Button type="button" variant="ghost" size="icon" className="size-11 md:size-8" aria-expanded={open} aria-controls={`${id}-ticks`} aria-label={t(open ? "row_fold" : "row_unfold", { name })} onClick={() => { props.onOpen(!open); }}>
            {open ? <ChevronDown className="size-4" aria-hidden="true" /> : <ChevronRight className="size-4 rtl:-scale-x-100" aria-hidden="true" />}
          </Button>
        ) : null}
        <p className={`flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 py-1 ${foldable ? "flex-col" : "ps-1"}`}>
          <span className="max-w-full font-medium break-words">{name}</span>
          <span className="max-w-full break-words text-muted-foreground">{summary()}</span>
        </p>
        <div className="relative w-24 shrink-0 md:w-28">
          <Input
            className={`h-11 text-end tabular-nums md:h-9 ${units === "mixed" ? "pe-16" : "pe-9"}`}
            inputMode="numeric"
            autoComplete="off"
            autoFocus={props.focus}
            aria-label={t(units === "g" ? "grams_of" : units === "ml" ? "millilitres_of" : "amount_of", { name })}
            aria-required="true"
            aria-invalid={props.invalid}
            value={row.amount}
            onChange={(event) => { props.onAmount(event.target.value); }}
          />
          <span className="pointer-events-none absolute end-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden="true">{units === "mixed" ? t("unit_either") : unitSymbol(units)}</span>
        </div>
        <IconButton label={t("row_remove", { name, who: props.who })} onClick={props.onRemove}>
          <X className="size-4" aria-hidden="true" />
        </IconButton>
      </div>
      {foldable && open ? (
        <div id={`${id}-ticks`} role="group" aria-label={t("row_ticks", { name })} className="flex flex-col gap-2 border-t p-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-muted-foreground">{t("untick_hint")}</p>
            <Button type="button" variant="ghost" className="h-11 px-3 md:h-8" onClick={() => { props.onTick(offered, ticked.length < offered.length); }}>
              {t(ticked.length < offered.length ? "tick_all" : "untick_all")}
            </Button>
          </div>
          {(tree?.headings ?? []).map((heading) => {
            const count = heading.members.filter((other) => row.ticked.includes(other)).length;
            const full = count === heading.members.length;
            return (
              <div key={heading.id} className="rounded-lg border">
                <label className="flex min-h-11 items-center gap-2 rounded-t-lg border-b bg-muted/50 px-2 md:min-h-9">
                  <input type="checkbox" className={BOX} checked={full} ref={(box) => { if (box !== null) { box.indeterminate = count > 0 && !full; } }} onChange={() => { props.onTick(heading.members, !full); }} />
                  <span className="min-w-0 flex-1 font-medium break-words">{labelOf(heading.id)}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">{t("row_heading_count", { ticked: count, total: heading.members.length })}</span>
                </label>
                <div className="px-4 py-1">{list(heading.members)}</div>
              </div>
            );
          })}
          {list([...(tree?.loose ?? []), ...others])}
        </div>
      ) : null}
    </li>
  );
}
