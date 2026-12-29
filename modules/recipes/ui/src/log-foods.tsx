"use client";
// F8: what comes out of stock. One row per food of the recipe, with what was used of it, the question which product
// where more than one is in stock, and whatever went in that the recipe doesn't have.
import { CircleAlert, X } from "lucide-react";
import { useState } from "react";
import type { FoodViewWire } from "@gramstock/catalog-contract/wire";
import type { MealPlanWire } from "@gramstock/recipes-contract/wire";
import type { Measure } from "@gramstock/shared/amounts/shared";
import type { FoodId } from "@gramstock/shared/ids";
import { Button } from "@gramstock/ui/components/button";
import { AmountBox } from "./amount-box.tsx";
import { difference } from "./cook-model.ts";
import { FoodPicker, type FoodChoice } from "./food-picker.tsx";
import { isDish } from "./foods.ts";
import { amountText, dateText } from "./format.ts";
import { filledRow, lineAmount, typedLine, type LogRow, type RowState, type TypedLine } from "./log-model.ts";
import type { Locale, RecipesMessages } from "./messages.ts";

export interface FoodsProps {
  readonly t: RecipesMessages;
  readonly locale: Locale;
  /** Every food that can be named here, deleted ones on the lines too. */
  readonly views: ReadonlyMap<FoodId, FoodViewWire>;
  readonly name: (id: FoodId) => string;
  /** What "Something else" and "Anything else?" search. */
  readonly choices: readonly FoodChoice[];
  readonly choicesLoading: boolean;
  readonly choicesFailed: boolean;
  /** The plan of what is typed; null stock without the stock module. */
  readonly plan: MealPlanWire;
  readonly held: ReadonlyMap<FoodId, MealPlanWire["held"][number]>;
}

export function FoodRows(props: FoodsProps & { rows: readonly { readonly row: LogRow; readonly state: RowState }[]; change: (food: FoodId, state: RowState) => void }) {
  return (
    <ul className="flex flex-col divide-y rounded-xl border">
      {props.rows.map(({ row, state }) => (
        <RecipeRow key={row.food_id} {...props} row={row} state={state} set={(next) => { props.change(row.food_id, next); }} />
      ))}
    </ul>
  );
}

function RecipeRow(props: FoodsProps & { row: LogRow; state: RowState; set: (state: RowState) => void }) {
  const { t, locale, row, state, set, name } = props;
  const [searching, setSearching] = useState(false);
  const food = name(row.food_id);
  const lower = food.toLocaleLowerCase(locale);
  const measure = props.views.get(row.food_id)?.food.measure ?? "g";
  const asking = !state.out && state.lines.length === 0;
  const use = (food_id: FoodId, amount: number) => {
    setSearching(false);
    set({ out: false, lines: [typedLine(food_id, amount)] });
  };
  return (
    <li className="grid gap-x-4 gap-y-1 px-4 py-3 text-sm @min-[36rem]:grid-cols-[10rem_minmax(0,1fr)]" role="group" aria-label={food}>
      <div className="flex items-start justify-between gap-2 @min-[36rem]:flex-col @min-[36rem]:justify-start">
        <div className="min-w-0">
          <p className="font-medium break-words"><bdi>{food}</bdi></p>
          <p className="text-muted-foreground">{t("log_recipe_amount", { amount: amountText(row.amount, measure, locale) })}</p>
        </div>
        {state.out ? (
          <Button type="button" variant="ghost" className="h-11 px-2 md:h-8" aria-label={t("log_put_back_label", { name: lower })} onClick={() => { set(filledRow(row)); }}>{t("log_put_back")}</Button>
        ) : null}
      </div>
      <div className="flex min-w-0 flex-col gap-2">
        {state.out ? <p className="text-muted-foreground">{t("log_left_out")}</p> : null}
        {state.lines.map((line, at) => (
          <Line
            key={line.food_id}
            {...props}
            line={line}
            set={(next) => { set({ out: false, lines: state.lines.map((each, index) => (index === at ? next : each)) }); }}
            // With a product to choose, removing it asks again; without one the row is left out.
            remove={() => { setSearching(false); set({ out: row.choices.length === 0, lines: [] }); }}
          />
        ))}
        {!asking ? null : searching ? (
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <p className="font-medium">{t("log_search_what", { name: lower })}</p>
              <Button type="button" variant="ghost" className="h-11 px-2 md:h-8" onClick={() => { setSearching(false); }}>{t("cancel")}</Button>
            </div>
            <Search {...props} label={t("log_search_for", { name: lower })} placeholder={t("log_search_placeholder")} autoFocus taken={[]} choose={(id) => { use(id, row.amount); }} />
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <p className="font-medium">{t("log_which", { name: lower })}<span aria-hidden="true">{" *"}</span></p>
            <div className="flex flex-col gap-1">
              {row.choices.map((choice) => {
                const held = props.held.get(choice.food_id);
                return (
                  <Button key={choice.food_id} type="button" variant="outline" className="h-auto min-h-11 justify-between gap-3 px-3 py-1.5 text-start whitespace-normal" onClick={() => { use(choice.food_id, choice.amount); }}>
                    <span className="min-w-0 break-words"><bdi>{name(choice.food_id)}</bdi></span>
                    {held === undefined ? null : <span className="shrink-0 font-normal text-muted-foreground">{t("log_in_stock", { amount: amountText(held.amount, props.views.get(choice.food_id)?.food.measure ?? measure, locale) })}</span>}
                  </Button>
                );
              })}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="ghost" className="h-11 px-2 md:h-8" onClick={() => { setSearching(true); }}>{t("log_something_else")}</Button>
              <Button type="button" variant="ghost" className="h-11 px-2 md:h-8" onClick={() => { set({ out: true, lines: [] }); }}>{t("log_left_it")}</Button>
            </div>
          </div>
        )}
      </div>
    </li>
  );
}

/** `heading` is off where these are all the foods there are. */
export function ExtraFoods(props: FoodsProps & { heading: boolean; extra: readonly TypedLine[]; taken: readonly FoodId[]; change: (extra: readonly TypedLine[]) => void }) {
  const { t, extra, change } = props;
  return (
    <div className="flex flex-col gap-2">
      {!props.heading ? null : (
        <>
          <h3 className="font-medium">{t("log_else")}</h3>
          <p className="text-sm text-muted-foreground">{t("log_else_hint")}</p>
        </>
      )}
      {extra.length === 0 ? null : (
        <ul className="flex flex-col gap-2 rounded-xl border px-4 py-3 text-sm">
          {extra.map((line, at) => (
            <li key={line.food_id}>
              <Line {...props} line={line} set={(next) => { change(extra.map((each, index) => (index === at ? next : each))); }} remove={() => { change(extra.filter((_, index) => index !== at)); }} />
            </li>
          ))}
        </ul>
      )}
      <Search {...props} label={t("log_else_search")} placeholder={t("log_else_search")} autoFocus={false} choose={(id) => { change([...extra, { food_id: id, text: "" }]); }} />
    </div>
  );
}

function Search(props: FoodsProps & { label: string; placeholder: string; autoFocus: boolean; taken: readonly FoodId[]; choose: (id: FoodId) => void }) {
  return (
    <FoodPicker
      t={props.t}
      chosen=""
      isNew={false}
      autoFocus={props.autoFocus}
      invalid={false}
      choices={props.choices.filter((choice) => !props.taken.includes(choice.food.id))}
      loading={props.choicesLoading}
      failed={props.choicesFailed}
      label={props.label}
      placeholder={props.placeholder}
      none={props.t("log_search_none")}
      onChoose={(food) => { if (food !== null) { props.choose(food.id); } }}
    />
  );
}

/** One food that went in: what there is of it, how much was used and what that leaves. */
function Line(props: FoodsProps & { line: TypedLine; set: (line: TypedLine) => void; remove: () => void }) {
  const { t, line, name } = props;
  const view = props.views.get(line.food_id);
  const measure = view?.food.measure ?? "g";
  const food = name(line.food_id);
  const amount = lineAmount(line);
  const said = stockSaid(props, line.food_id, measure, amount);
  return (
    <div className="flex items-start gap-2">
      <div className="min-w-0 flex-1">
        <p className="break-words"><bdi>{food}</bdi></p>
        {said.sub === null ? null : <p className="text-muted-foreground">{said.sub}</p>}
        {said.more === null ? null : (
          <p className="flex gap-1.5 font-medium">
            <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span className="min-w-0">{said.more}</span>
          </p>
        )}
      </div>
      <AmountBox label={t("log_amount_label", { name: food })} unit={measure} value={line.text} invalid={line.text !== "" && amount === null} onChange={(text) => { props.set({ ...line, text }); }} />
      <Button type="button" variant="ghost" size="icon" className="size-11 shrink-0" aria-label={t("log_remove", { name: food })} onClick={props.remove}>
        <X className="size-4" aria-hidden="true" />
      </Button>
    </div>
  );
}

/** "300 g in stock, frozen. Used up", and what is said when more is used than there is. */
function stockSaid(props: FoodsProps, food: FoodId, measure: Measure, amount: number | null): { sub: string | null; more: string | null } {
  const { t, locale, plan } = props;
  const stock = plan.stock;
  if (stock === null) {
    return { sub: null, more: null };
  }
  const view = props.views.get(food);
  const held = props.held.get(food);
  // E5: what stock lacks of a recipe's dish is made from its ingredients.
  const made = view !== undefined && isDish(view) && [...stock.packages, ...stock.nothing].some((entry) => entry.for_dish === food);
  if (held === undefined) {
    // Every food stock knows of is in `held`; one that isn't there is never kept (B9a), once it has been asked about.
    return { sub: plan.rows.some((row) => row.food_id === food) ? t("log_never_stocked") : null, more: null };
  }
  const first = stock.packages.find((entry) => entry.package.product_id === food);
  const loose = view?.kind === "product" && view.product.loose;
  const date = first?.package.date ?? null;
  const note =
    held.packages > 1
      ? t("log_packages", { count: held.packages })
      : first === undefined
        ? null
        : first.package.frozen
          ? t("cooked_frozen")
          : loose
            ? t("cooked_loose")
            : first.package.opened_at !== null
              ? t("cooked_opened")
              : date === null || first.date_type === null || first.date_type === "none"
                ? null
                : t(first.date_type === "use_by" ? "cooked_detail_use_by" : "cooked_detail_best_before", { date: dateText(date, locale) });
  if (held.amount === 0) {
    return { sub: t("log_none_in_stock"), more: amount === null ? null : t(made ? "log_from_ingredients" : "log_counts_only") };
  }
  const has = [t("log_in_stock", { amount: amountText(held.amount, measure, locale) }), note].filter((part) => part !== null).join(", ");
  if (amount === null) {
    return { sub: has, more: null };
  }
  if (amount > held.amount) {
    return { sub: has, more: made ? t("log_from_ingredients") : t("log_over", { amount: amountText(difference(amount, held.amount), measure, locale) }) };
  }
  return { sub: `${has}. ${amount === held.amount ? t("log_used_up") : t("log_left_after", { amount: amountText(difference(held.amount, amount), measure, locale) })}`, more: null };
}
