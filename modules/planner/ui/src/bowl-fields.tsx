"use client";
// "The bowl" in the add panel (F14): each part of the template beside the foods it was filled with, any of which can be swapped.
import type { LocalDate } from "@gramstock/shared/dates";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ShoppingCart, Undo2 } from "lucide-react";
import { useId } from "react";
import type { PersonRecord } from "@gramstock/identity-contract/records";
import { formatAmount } from "@gramstock/shared/format-amount";
import type { FoodId, PersonId } from "@gramstock/shared/ids";
import { Button } from "@gramstock/ui/components/button";
import { usePlannerApi } from "./api.tsx";
import { missingFrom, type BowlChoiceWire, type BowlPartWire, type BowlPlace, type FilledBowlPart, type Swaps } from "./bowl.ts";
import { Failure } from "./card.tsx";
import { useNames } from "./food-name.ts";
import { amountText, shortDate } from "./format.ts";
import type { PlannerMessages } from "./messages.ts";

const LEFT_OUT = "";

export function BowlFields(props: { t: PlannerMessages; locale: string; bowl: readonly FilledBowlPart[]; eaters: readonly PersonRecord[];
  /** Each eater's portion; null while their box holds no amount. */
  grams: ReadonlyMap<PersonId, number | null>; swaps: Swaps; change: (swaps: Swaps) => void }) {
  const { t, locale, bowl, swaps } = props;
  const api = usePlannerApi();
  const names = useNames(locale);
  const id = useId();
  const ids = [...new Set(bowl.flatMap(({ part }) => [...(part.category_id === null ? [] : [part.category_id]), ...part.choices.flatMap((choice) => [choice.food_id, ...choice.missing])]))];
  // The foods stay on screen while a bowl filled again asks for a different set.
  const foods = useQuery(api.catalog.getFoods.queryOptions({ input: { ids }, placeholderData: (previous) => previous }));
  if (foods.data === undefined) {
    return foods.isError ? <Failure>{t("load_failed")}</Failure> : <p role="status">{t("loading")}</p>;
  }
  const views = new Map(foods.data.map((view) => [view.food.id, view]));
  const nameOf = (food: FoodId): string => {
    const view = views.get(food);
    return view === undefined ? "…" : names.food(view);
  };
  const measureOf = (food: FoodId) => views.get(food)?.food.measure ?? "g";
  const list = (words: readonly string[]) => new Intl.ListFormat(locale, { type: "conjunction" }).format(words);

  const partName = (part: BowlPartWire): string => {
    const food = part.category_id ?? part.choices[0]?.food_id;
    // Its size and brand are in the box beside it.
    return part.name ?? (food === undefined ? "…" : (views.get(food)?.food.name ?? "…"));
  };
  /** A food with how much there is of it for this meal, or what keeps it from being made. */
  const optionText = (choice: BowlChoiceWire): string => {
    const name = nameOf(choice.food_id);
    const lacks = choice.missing.filter((food) => food !== choice.food_id);
    if (lacks.length > 0) {
      return t("bowl_missing", { name, foods: list(lacks.map(nameOf)) });
    }
    if (choice.left === null || (choice.left === 0 && choice.relies_on !== null)) {
      return name;
    }
    if (choice.left === 0) {
      return t(choice.in_stock === 0 ? "bowl_none" : "bowl_used_up", { name });
    }
    return t("bowl_left", { name, amount: formatAmount(choice.left, measureOf(choice.food_id), locale) });
  };
  /** C11: a date worked out from a shelf life says so. */
  const dateOf = (date: LocalDate, choice: BowlChoiceWire) => (choice.date_origin === "default" ? t("date_estimated", { date: shortDate(date, locale) }) : shortDate(date, locale));
  /** What to know about the food in a place, beyond how much there is. */
  const noteOf = ({ choice, options }: BowlPlace, part: BowlPartWire): string | null => {
    if (choice === null) {
      // `options` are the foods no other place has: fewer than all of them when some are taken.
      return options.some((row) => row.relies_on !== null) ? null : t(options.length < part.choices.length ? "bowl_no_others" : "bowl_nothing");
    }
    if (choice.relies_on === null) {
      return (choice.left ?? 0) > 0 ? t("bowl_needs", { amount: formatAmount(choice.need, measureOf(choice.food_id), locale) }) : null;
    }
    if (choice.relies_on === "past_date") {
      return choice.date === null ? t("past_no_date") : t("past_date", { date: dateOf(choice.date, choice) });
    }
    if (choice.left !== null && choice.left < choice.need) {
      return t("bowl_from_recipe");
    }
    if (choice.relies_on === "frozen") {
      return t("bowl_frozen");
    }
    return choice.date === null ? null : t("bowl_date", { date: dateOf(choice.date, choice) });
  };

  const oneBowl = bowl.reduce((total, { places }) => total + places.reduce((sum, row) => sum + (row.choice?.each ?? 0), 0), 0);
  /** A person's amount of a food: the bowl's, as much as their portion is of one bowl (F14). */
  const shareOf = (person: PersonId, each: number): number => {
    const grams = props.grams.get(person) ?? oneBowl;
    const share = grams === oneBowl ? each : (each * grams) / oneBowl;
    return share >= 10 ? Math.round(share) : Math.round(share * 10) / 10;
  };

  const place = (part: BowlPartWire, row: BowlPlace, index: number, count: number) => {
    const { key, choice, swapped, options, canLeaveOut } = row;
    const label = count === 1 ? partName(part) : t("bowl_place", { part: partName(part), number: index + 1 });
    const note = noteOf(row, part);
    const set = (food: FoodId | null) => { props.change(new Map(swaps).set(key, food)); };
    return (
      <div key={key} className="flex flex-col gap-1">
        <div className="flex items-center gap-1">
          <div className="relative min-w-0 flex-1">
            <select
              aria-label={label}
              aria-describedby={`${id}-${key}`}
              className="h-9 w-full appearance-none truncate rounded-lg border border-input bg-background ps-2.5 pe-8 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 max-md:h-11 md:text-sm"
              value={choice?.food_id ?? LEFT_OUT}
              onChange={(event) => { set(options.find((row) => row.food_id === event.target.value)?.food_id ?? null); }}
            >
              {options.map((row) => (
                <option key={row.food_id} value={row.food_id}>{optionText(row)}</option>
              ))}
              {canLeaveOut || choice === null ? <option value={LEFT_OUT}>{t("bowl_leave_out")}</option> : null}
            </select>
            <ChevronDown className="pointer-events-none absolute end-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          </div>
          {swapped ? (
            <Button type="button" variant="ghost" className="size-9 max-md:size-11" aria-label={t("bowl_undo", { part: label })} onClick={() => { const next = new Map(swaps); next.delete(key); props.change(next); }}>
              <Undo2 className="size-4 rtl:-scale-x-100" aria-hidden="true" />
            </Button>
          ) : null}
        </div>
        <p id={`${id}-${key}`} className="flex flex-wrap justify-between gap-x-3 px-1 text-sm text-muted-foreground">
          <span>
            {choice === null ? "" : new Intl.ListFormat(locale, { type: "unit" }).format(props.eaters.map((person) => t("bowl_portion", { name: person.display_name, amount: amountText(shareOf(person.id, choice.each), measureOf(choice.food_id), locale) })))}
          </span>
          {note === null ? null : <span className={choice?.relies_on === "past_date" ? "text-destructive" : ""}>{note}</span>}
        </p>
      </div>
    );
  };

  const missing = missingFrom(bowl);
  return (
    <section aria-labelledby={`${id}-title`} className="flex flex-col gap-3">
      <div className="flex min-h-11 items-center justify-between gap-3">
        <h3 id={`${id}-title`} className="text-sm font-medium">{t("bowl_title")}</h3>
        <Button type="button" variant="ghost" className="h-11 px-3" disabled={!bowl.some(({ places }) => places.some((row) => row.swapped))} onClick={() => { props.change(new Map()); }}>
          <Undo2 className="size-4 rtl:-scale-x-100" aria-hidden="true" />
          {t("bowl_undo_all")}
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">{t("bowl_hint")}</p>
      {bowl.map(({ part, places }) => (
        <div key={part.id} className="grid grid-cols-[minmax(0,1fr)_minmax(0,2.2fr)] gap-3">
          <span className="py-2 text-sm font-medium break-words"><bdi>{partName(part)}</bdi></span>
          <div className="flex min-w-0 flex-col gap-2">
            {places.length === 0 ? <p className="py-2 text-sm text-muted-foreground">{t("bowl_no_foods")}</p> : places.map((row, index) => place(part, row, index, places.length))}
          </div>
        </div>
      ))}
      {missing.length === 0 ? null : (
        <div role="note" className="flex gap-3 rounded-lg border p-3 text-sm">
          <ShoppingCart className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <p className="font-medium">{t("bowl_not_in_house", { count: missing.length })}</p>
            <p className="break-words text-muted-foreground">{list(missing.map(nameOf))}</p>
          </div>
        </div>
      )}
    </section>
  );
}
