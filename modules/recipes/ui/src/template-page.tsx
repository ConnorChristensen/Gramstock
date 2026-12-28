"use client";
// One template to read (E12): each group with the foods in the house it can be made of, and the steps, at a multiplier of one
// person's bowl. The amounts are worked out here; what there is, and whether it is enough, is asked of the module.
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Minus, Pencil, Plus, TriangleAlert } from "lucide-react";
import { useId, useMemo, useState, type ReactNode } from "react";
import type { FoodViewWire } from "@gramstock/catalog-contract/wire";
import type { TemplateView } from "@gramstock/recipes-contract/inputs";
import { allowedFoods } from "@gramstock/recipes-contract/records";
import type { TemplateStockWire } from "@gramstock/recipes-contract/wire";
import type { Measure } from "@gramstock/shared/amounts/shared";
import { addDays, compareDates, type LocalDate } from "@gramstock/shared/dates";
import { RecipeTemplateId, type FoodId } from "@gramstock/shared/ids";
import { Badge } from "@gramstock/ui/components/badge";
import { Button } from "@gramstock/ui/components/button";
import { Skeleton } from "@gramstock/ui/components/skeleton";
import { useRecipesApi } from "./api.tsx";
import { BackLink, Notice } from "./editor-parts.tsx";
import { recipesErrorOf } from "./errors.ts";
import { AmountHeld } from "./recipe-cards.tsx";
import { BesideFood, FoodButton, useFoodPanel, type FoodPanelContents } from "./food-panel.tsx";
import { partName, useFoodName, useOpenedFoodName } from "./foods.ts";
import { amountText, dayText, numberText, scaledText } from "./format.ts";
import { lastCookedSentence } from "./last-cooked.ts";
import { recipesMessages, type Locale, type RecipesMessages } from "./messages.ts";
import { readTimes, timesAmount, timesDown, timesUp } from "./times.ts";

const PAGE = "mx-auto flex w-full max-w-6xl flex-col gap-4 p-4 md:p-6";
const CARD = "rounded-xl border text-sm";
/** A date this close is said, as on the stock screen (C1). */
const SOON_DAYS = 7;

interface Panels extends FoodPanelContents {
  /** Another module's button beside Edit, such as "Add to plan". */
  readonly action?: ReactNode;
  /** Another module's card under the steps: nutrition, at the multiplier shown. */
  readonly nutrition?: ((times: number, onOpenFood: (id: FoodId, button: HTMLButtonElement) => void) => ReactNode) | undefined;
}

type Part = TemplateView["parts"][number];
type FoodStock = TemplateStockWire["parts"][number]["foods"][number];

export function TemplatePage(props: { locale: Locale; templateId: string } & Panels) {
  const t = useMemo(() => recipesMessages(props.locale), [props.locale]);
  const id = RecipeTemplateId.safeParse(props.templateId);
  return id.success ? <Loader {...props} t={t} id={id.data} /> : <Notice t={t} text={t("template_missing")} />;
}

function Loader(props: { t: RecipesMessages; locale: Locale; id: RecipeTemplateId } & Panels) {
  const { t } = props;
  const api = useRecipesApi();
  const template = useQuery(api.recipes.getTemplate.queryOptions({ input: { id: props.id } }));
  const ids = [...new Set((template.data?.parts ?? []).flatMap((part) => part.rows.flatMap((row) => [row.food_id, ...row.ticked])))].sort();
  // What was read stays while an edited template's foods are read again.
  const foods = useQuery({ ...api.catalog.getFoods.queryOptions({ input: { ids } }), enabled: ids.length > 0, placeholderData: keepPreviousData });
  // A failed refetch must not take the template away from someone reading it: only a read that never succeeded is a failure.
  if (template.isError && template.data === undefined) {
    return recipesErrorOf(template.error)?.code === "template_not_found" ? (
      <Notice t={t} text={t("template_missing")} />
    ) : (
      <Notice t={t} text={t("template_failed")} retry={() => { void template.refetch(); }} />
    );
  }
  if (foods.isError && foods.data === undefined) {
    return <Notice t={t} text={t("template_failed")} retry={() => { void foods.refetch(); }} />;
  }
  if (template.data === undefined || (ids.length > 0 && foods.data === undefined)) {
    return (
      <section className={PAGE} role="status">
        <span className="sr-only">{t("loading")}</span>
        <Skeleton className="h-9 w-64" />
        <Skeleton className="h-64 w-full" />
      </section>
    );
  }
  if (template.data.template.archived_at !== null) {
    return <Notice t={t} text={t("template_deleted")} />;
  }
  return <Template t={t} locale={props.locale} view={template.data} foods={foods.data ?? []} food={props.food} stock={props.stock} action={props.action} nutrition={props.nutrition} />;
}

/** A food a part can be made of, as a row shows it. */
interface Row {
  readonly id: FoodId;
  readonly name: string;
  readonly measure: Measure;
  readonly need: number;
  /** Null without the stock module, and when stock couldn't be read. */
  readonly found: FoodStock | null;
  /** There is only expired food. It is shown, but never counts. */
  readonly gone: boolean;
}

/** A group as the page shows it. */
interface BowlPart {
  readonly part: Part;
  readonly name: string;
  readonly rows: readonly Row[];
  /** The group's one food, when it is shown as that food. */
  readonly solo: FoodId | null;
  /** The amount the step says once: the one food's, or that of each of several that all have the same. */
  readonly each: number | null;
  readonly measures: ReadonlySet<Measure>;
  /** Every food it allows was deleted from the food list. */
  readonly deleted: boolean;
}

/** Whether anything can be said of a food: it is there, it never runs out, it can be made, or it has expired. */
const isListed = (found: FoodStock): boolean => found.relies_on !== null || (found.in_stock ?? 0) > 0 || found.expired !== null;

function Template(props: { t: RecipesMessages; locale: Locale; view: TemplateView; foods: readonly FoodViewWire[] } & Panels) {
  const { t, locale, view } = props;
  const api = useRecipesApi();
  const nameOf = useFoodName(locale);
  const panel = useFoodPanel();
  const { chosen, choose } = panel;
  const [times, setTimes] = useState(1);
  const check = useQuery({
    ...api.recipes.checkTemplateStock.queryOptions({ input: { id: view.template.id, times } }),
    placeholderData: keepPreviousData,
    retry: false,
  });
  const tooLarge = check.isError && recipesErrorOf(check.error)?.code === "invalid_amount";
  // Null without the stock module; undefined while it is read, and when it couldn't be.
  const stock = check.data;
  const reading = stock === undefined && !check.isError;

  const foods = new Map(props.foods.map((food) => [food.food.id, food]));
  const names = new Map(props.foods.map((food) => [food.food.id, nameOf(food)]));
  const measureOf = (id: FoodId): Measure => foods.get(id)?.food.measure ?? "g";
  const isDeleted = (id: FoodId) => typeof foods.get(id)?.food.archived_at === "string";
  const bowlPart = (part: Part): BowlPart => {
    const allowed = allowedFoods(part.rows);
    const amounts = new Map(allowed.map((food) => [food.food_id, food.amount_each]));
    const [first] = allowed;
    const name = partName(part, names);
    const own: string | null = part.name;
    // A group of one food that goes by its name has nothing to choose, and is shown as that food.
    const solo = allowed.length === 1 && first !== undefined && (own === null || own === foods.get(first.food_id)?.food.name) ? first.food_id : null;
    const rowOf = (id: FoodId, found: FoodStock | null): Row => ({
      id,
      name: names.get(id) ?? "…",
      measure: measureOf(id),
      need: timesAmount(amounts.get(id) ?? 0, times),
      found,
      gone: found !== null && found.relies_on === null && found.in_stock === 0 && found.expired !== null,
    });
    const found = stock?.parts.find((other) => other.id === part.id)?.foods;
    const rows = (): Row[] => {
      // The one food's row is there whatever there is of it: nothing else would say "none" in its place.
      if (solo !== null) {
        return [rowOf(solo, found?.find((each) => each.food_id === solo) ?? null)];
      }
      if (stock) {
        return (found ?? []).filter((each) => amounts.has(each.food_id) && isListed(each)).map((each) => rowOf(each.food_id, each));
      }
      return allowed.filter((food) => !isDeleted(food.food_id)).map((food) => rowOf(food.food_id, null));
    };
    return {
      part,
      name: solo === null ? name : (names.get(solo) ?? name),
      rows: rows(),
      solo,
      // One amount for all of them is said once, after the group's name.
      each: (solo !== null || allowed.length > 1) && new Set(amounts.values()).size === 1 ? (first?.amount_each ?? null) : null,
      measures: new Set(allowed.map((food) => measureOf(food.food_id))),
      deleted: allowed.every((food) => isDeleted(food.food_id)),
    };
  };
  const parts = view.parts.map(bowlPart);

  const chosenName = useOpenedFoodName(locale, chosen, props.foods);

  const page = (
    <section className={PAGE}>
      <BackLink href="/recipes">{t("title")}</BackLink>
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="min-w-0 text-2xl font-semibold break-words">{view.template.name}</h1>
            <Badge variant="outline">{t("template_badge")}</Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            {t("template_filled")} {view.last_cooked_at === null ? t("template_never_cooked") : lastCookedSentence(t, view.last_cooked_at, locale)}
          </p>
        </div>
        {/* On a phone the other module's button, the main one, comes first and takes the whole width. */}
        <div className="flex flex-wrap gap-2 max-md:flex-col-reverse">
          <Button asChild variant="outline" className="h-11 px-4">
            <a href={`/recipes/templates/${view.template.id}/edit`}>
              <Pencil className="size-4" aria-hidden="true" />
              {t("edit")}
            </a>
          </Button>
          {props.action}
        </div>
      </div>
      {/* Two columns by the room the template has, not the window's width: the food's panel takes some of it. */}
      <div className="@container">
        <div className="grid items-start gap-4 @min-[44rem]:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
          <div className={`${CARD} overflow-hidden`}>
            <div className="flex flex-col gap-4 p-4 pb-3">
              <Multiplier t={t} locale={locale} times={times} change={setTimes} tooLarge={tooLarge} />
              <h2 className="font-medium">{t("ingredients")}</h2>
            </div>
            <table className="w-full table-fixed border-separate border-spacing-0 [&>tbody:last-child>tr:last-child>*]:border-b-0">
              <thead>
                <tr>
                  <th scope="col" className="w-[56%] border-y py-2 ps-4 pe-2 text-start font-medium">{t("column_food")}</th>
                  <th scope="col" className="border-y py-2 ps-2 pe-4 text-end font-medium">{t(stock === null || check.isError ? "column_amount" : "column_amount_stock")}</th>
                </tr>
              </thead>
              {parts.map(({ part, name, rows, solo }) => (
                <tbody key={part.id}>
                  {solo !== null ? (
                    rows.map((row) => <SoloPart key={row.id} t={t} locale={locale} part={part} row={row} today={stock ? stock.today : null} missing={stock?.missing} reading={reading} deleted={isDeleted(row.id)} chosen={chosen} onChoose={choose} />)
                  ) : (
                    <>
                      <PartHeading t={t} part={part} name={name} rows={rows} missing={stock ? stock.missing : undefined} known={Boolean(stock)} />
                      {reading ? (
                        <tr>
                          <td colSpan={2} className="border-b px-4 py-2.5"><Skeleton className="h-5 w-full" /></td>
                        </tr>
                      ) : (
                        rows.map((row) => (
                          <tr key={row.id} className={row.id === chosen ? "bg-muted" : undefined}>
                            <th scope="row" className="border-b py-2 ps-8 pe-2 text-start font-normal">
                              <FoodButton id={row.id} name={row.name} chosen={chosen} onChoose={choose} className="flex max-w-full min-w-0 font-medium [overflow-wrap:anywhere]" />
                              {row.found === null || !stock ? null : <Notes t={t} locale={locale} row={row} found={row.found} today={stock.today} />}
                            </th>
                            <td className="border-b py-2 ps-2 pe-4 text-end tabular-nums"><Amount t={t} locale={locale} row={row} short={undefined} /></td>
                          </tr>
                        ))
                      )}
                    </>
                  )}
                </tbody>
              ))}
            </table>
            {check.isError && !tooLarge ? (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t p-4">
                <p role="alert" className="text-destructive">{t("stock_failed")}</p>
                <Button type="button" variant="outline" className="h-11 px-4" onClick={() => { void check.refetch(); }}>{t("retry")}</Button>
              </div>
            ) : null}
          </div>
          <div className="flex min-w-0 flex-col gap-4">
          <div className={`${CARD} p-4`}>
            <h2 className="mb-2 font-medium">{t("steps")}</h2>
            <ol className="flex flex-col divide-y">
              {parts.map(({ part, name, rows, solo, each, measures, deleted }, index) => (
                <li key={part.id} className="flex gap-3 py-3">
                  <span aria-hidden="true" className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium tabular-nums">{index + 1}</span>
                  <div className="flex min-w-0 flex-1 flex-col gap-2">
                    <ul aria-label={t("step_ingredients", { number: index + 1 })} className="flex flex-col gap-1 rounded-lg bg-muted/50 px-3 py-2">
                      {each !== null ? (
                        <OneAmount t={t} locale={locale} part={part} name={name} need={timesAmount(each, times)} measures={measures} food={solo} deleted={deleted} chosen={chosen} onChoose={choose} />
                      ) : reading ? (
                        <li><Skeleton className="h-5 w-full" /></li>
                      ) : rows.every((row) => row.gone) ? (
                        <li className="text-muted-foreground">{t("part_none")}</li>
                      ) : (
                        <>
                          <li className="text-muted-foreground">{theseRule(t, part)}</li>
                          {rows.filter((row) => !row.gone).map((row) => (
                            <Use key={row.id} amount={scaledText(row.need, row.measure, locale)}>
                              <FoodButton id={row.id} name={row.name} chosen={chosen} onChoose={choose} className="max-w-full [overflow-wrap:anywhere]" />
                            </Use>
                          ))}
                        </>
                      )}
                    </ul>
                    {part.instructions === null ? null : <p className="leading-relaxed break-words whitespace-pre-line">{part.instructions}</p>}
                  </div>
                </li>
              ))}
            </ol>
          </div>
          {props.nutrition?.(times, choose)}
          </div>
        </div>
      </div>
    </section>
  );

  // One tree with the panel open or not, so the page (and what is typed as the multiplier) stays as it is.
  return <BesideFood t={t} panel={panel} name={chosenName} food={props.food} stock={props.stock}>{page}</BesideFood>;
}

/** How many times one person's bowl. What isn't a number leaves the page at the last one that was, which comes back on leaving the box. */
function Multiplier(props: { t: RecipesMessages; locale: string; times: number; change: (times: number) => void; tooLarge: boolean }) {
  const { t, locale, times, change } = props;
  const id = useId();
  // Null when the box shows the multiplier itself.
  const [typed, setTyped] = useState<string | null>(null);
  const bad = typed !== null && readTimes(typed) === null;
  const problem = bad ? t("times_error") : props.tooLarge ? t("times_too_large") : null;
  const set = (next: number) => {
    setTyped(null);
    change(next);
  };
  const button = "flex w-11 items-center justify-center outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-40";
  return (
    <div className="flex flex-col gap-1.5">
      <div role="group" aria-label={t("times_group")} className="flex h-11 w-fit rounded-lg border border-input">
        <button type="button" aria-label={t("times_less")} disabled={times <= 1} className={`${button} rounded-s-lg`} onClick={() => { set(timesDown(times)); }}>
          <Minus className="size-4" aria-hidden="true" />
        </button>
        <span className="relative flex border-x border-input">
          <input
            type="text"
            inputMode="decimal"
            autoComplete="off"
            maxLength={7}
            aria-label={t("times_label")}
            aria-invalid={problem !== null}
            aria-describedby={problem === null ? undefined : `${id}-problem`}
            className="w-24 bg-transparent px-5 text-center text-base font-medium tabular-nums outline-none focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:ring-2 aria-invalid:ring-destructive md:text-sm"
            value={typed ?? numberText(times, locale)}
            onChange={(event) => {
              setTyped(event.target.value);
              const next = readTimes(event.target.value);
              if (next !== null) {
                change(next);
              }
            }}
            onBlur={() => { setTyped(null); }}
          />
          <span aria-hidden="true" className="pointer-events-none absolute end-2 top-1/2 -translate-y-1/2 text-muted-foreground">{"x"}</span>
        </span>
        <button type="button" aria-label={t("times_more")} className={`${button} rounded-e-lg`} onClick={() => { set(timesUp(times)); }}>
          <Plus className="size-4" aria-hidden="true" />
        </button>
      </div>
      {problem === null ? null : <p id={`${id}-problem`} role="alert" className="text-destructive">{problem}</p>}
    </div>
  );
}

/** How many foods a part takes, as its heading says it: "choose 2", "choose 1 to 3" or "up to 3, optional". */
function headingRule(t: RecipesMessages, { min_count: min, max_count: max }: Part): string {
  if (max === null) {
    return min === 0 ? t("rule_any") : t("rule_at_least", { min });
  }
  return min === 0 ? t("rule_up_to", { count: max }) : min === max ? t("rule_choose", { count: max }) : t("rule_between", { min, max });
}

/** The same after a category's name in a step. */
function stepRule(t: RecipesMessages, { min_count: min, max_count: max }: Part): string {
  if (max === null) {
    return min === 0 ? t("step_any") : t("step_at_least", { min });
  }
  return min === 0 ? t("step_up_to", { count: max }) : min === max ? t("step_choose", { count: max }) : t("step_between", { min, max });
}

/** The same above the foods of a group whose amounts differ. */
function theseRule(t: RecipesMessages, { min_count: min, max_count: max }: Part): string {
  if (max === null) {
    return min === 0 ? t("step_any_these") : t("step_at_least_these", { min });
  }
  return min === 0 ? t("step_up_to_these", { count: max }) : min === max ? t("step_choose_these", { count: max }) : t("step_between_these", { min, max });
}

/** Whether the bowl can't do without this part and can't have it. */
function isLacking(part: Part, rows: readonly Row[], missing: readonly string[] | null | undefined): boolean {
  const enough = rows.filter((row) => row.found !== null && row.found.relies_on !== null).length;
  // Null when there were too many combinations to try: then each part is judged by its own foods.
  return part.min_count > 0 && (missing?.includes(part.id) ?? enough < part.min_count);
}

/** A part's name, how many foods it takes and how many there are to choose from; red when the bowl can't do without it and can't have it. */
function PartHeading(props: { t: RecipesMessages; part: Part; name: string; rows: readonly Row[]; missing: readonly string[] | null | undefined; known: boolean }) {
  const { t, part, rows } = props;
  const enough = rows.filter((row) => row.found !== null && row.found.relies_on !== null).length;
  const lacking = isLacking(part, rows, props.missing);
  const rule = headingRule(t, part);
  return (
    <tr>
      <th colSpan={2} scope="rowgroup" className="border-b bg-muted/60 px-4 py-2 text-start font-medium">
        <span className="flex flex-wrap items-center justify-between gap-x-3">
          <span className="min-w-0 [overflow-wrap:anywhere]">
            {props.name} <span className="font-normal text-muted-foreground">{rule}</span>
          </span>
          {props.known ? (
            <span className={`text-xs ${lacking ? "font-medium text-destructive" : "font-normal text-muted-foreground"}`}>
              {enough > 0 ? t("part_to_choose", { count: enough }) : t(rows.length === 0 ? "part_none" : "part_not_enough")}
            </span>
          ) : null}
        </span>
      </th>
    </tr>
  );
}

/** A group of one food: its heading is the food's own row, as there is nothing to choose. */
function SoloPart(props: { t: RecipesMessages; locale: string; part: Part; row: Row; today: LocalDate | null; missing: readonly string[] | null | undefined; reading: boolean; deleted: boolean; chosen: FoodId | null; onChoose: (id: FoodId, button: HTMLButtonElement) => void }) {
  const { t, locale, part, row, today } = props;
  return (
    <tr>
      <th colSpan={2} scope="rowgroup" className={`border-b px-4 py-2 text-start font-medium ${row.id === props.chosen ? "bg-muted" : "bg-muted/60"}`}>
        <span className="flex items-center justify-between gap-x-3">
          <span className="min-w-0 [overflow-wrap:anywhere]">
            <FoodButton id={row.id} name={row.name} chosen={props.chosen} onChoose={props.onChoose} className="inline-flex max-w-full min-w-0 [overflow-wrap:anywhere]" />
            {part.min_count === 0 ? <span className="font-normal text-muted-foreground"> {t("rule_optional")}</span> : null}
            {props.deleted ? <span className="block text-xs font-normal text-muted-foreground">{t("food_deleted")}</span> : null}
            {row.found === null || today === null ? null : <Notes t={t} locale={locale} row={row} found={row.found} today={today} inHeading />}
          </span>
          <span className="shrink-0 text-end font-normal tabular-nums">
            {props.reading ? <Skeleton className="h-5 w-24" /> : <Amount t={t} locale={locale} row={row} short={isLacking(part, [row], props.missing)} />}
          </span>
        </span>
      </th>
    </tr>
  );
}

/** What is needed / what there is. Both exact when there isn't enough and rounding would make them read the same. */
function Amount(props: { t: RecipesMessages; locale: string; row: Row; short: boolean | undefined }) {
  const { t, locale } = props;
  const { need, measure, found, gone } = props.row;
  const rounded = (value: number) => scaledText(value, measure, locale);
  if (found === null) {
    return <span className="whitespace-nowrap">{rounded(need)}</span>;
  }
  const have = gone ? (found.expired?.amount ?? 0) : found.in_stock;
  const short = !gone && found.relies_on === null;
  const text = short && have !== null && rounded(have) === rounded(need) ? (value: number) => amountText(value, measure, locale) : rounded;
  return <AmountHeld need={text(need)} have={have === null ? t("not_stocked") : text(have)} short={!gone && (props.short ?? short)} quiet={gone} />;
}

/** What to know of a food before choosing it: its date, the freezer, what can be made, what has expired. */
function Notes(props: { t: RecipesMessages; locale: string; row: Row; found: FoodStock; today: LocalDate; inHeading?: boolean }) {
  const { t, locale, found, today } = props;
  const { measure } = props.row;
  const { date, expired, in_stock } = found;
  const day = (value: LocalDate | null, origin: FoodStock["date_origin"]) => {
    const text = value === null ? "" : dayText(value, today, locale);
    // C11: a date worked out from a shelf life says so.
    return origin === "default" ? t("date_estimated", { date: text }) : text;
  };
  const made = found.relies_on !== null && in_stock !== null && in_stock < found.need;
  const notes = [
    date === null
      ? null
      : found.past !== null
        ? t(found.past === "overdue" ? "food_overdue" : "food_past_unknown", { date: day(date, found.date_origin) })
        : compareDates(date, addDays(today, SOON_DAYS)) <= 0
          ? t("food_date", { date: day(date, found.date_origin) })
          : null,
    found.frozen === 0 ? null : found.frozen === in_stock ? t("food_in_freezer") : t("in_freezer", { amount: amountText(found.frozen, measure, locale) }),
    made ? t(in_stock === 0 ? "it_can_be_made" : "rest_can_be_made") : null,
  ].filter((note) => note !== null);
  return (
    <>
      {notes.map((note) => (
        <span key={note} className="block text-xs font-normal break-words text-muted-foreground">{note}</span>
      ))}
      {expired === null ? null : (
        <span className="flex items-start gap-1 text-xs font-medium text-destructive">
          {props.inHeading ? null : <TriangleAlert className="mt-px size-3.5 shrink-0" aria-hidden="true" />}
          <span className="min-w-0 break-words">{props.row.gone ? t("food_expired", { date: day(expired.date, expired.date_origin) }) : t("food_expired_part", { amount: amountText(expired.amount, measure, locale), date: day(expired.date, expired.date_origin) })}</span>
        </span>
      )}
    </>
  );
}

function Use(props: { amount: string; children: ReactNode }) {
  return (
    <li className="flex items-baseline gap-3">
      <span className="w-16 shrink-0 text-end font-medium tabular-nums">{props.amount}</span>
      <span className="min-w-0 break-words">{props.children}</span>
    </li>
  );
}

/** What goes in from a group with one amount for all its foods: the food itself, or any of the group. */
function OneAmount(props: { t: RecipesMessages; locale: string; part: Part; name: string; need: number; measures: ReadonlySet<Measure>; food: FoodId | null; deleted: boolean; chosen: FoodId | null; onChoose: (id: FoodId, button: HTMLButtonElement) => void }) {
  const { t, locale, part, need, measures, food } = props;
  const [measure = "g"] = measures;
  // A group can hold foods in grams and foods in millilitres.
  const amount = measures.size > 1 ? `${new Intl.NumberFormat(locale, { maximumFractionDigits: need >= 10 ? 0 : 1 }).format(need)} ${t("unit_either")}` : scaledText(need, measure, locale);
  return (
    <Use amount={amount}>
      {food === null ? <span className="font-medium">{props.name}</span> : <FoodButton id={food} name={props.name} chosen={props.chosen} onChoose={props.onChoose} className="max-w-full font-medium [overflow-wrap:anywhere]" />}
      <span className="text-muted-foreground">{food !== null ? (part.min_count === 0 ? t("step_optional") : "") : stepRule(t, part)}</span>
      {props.deleted ? <span className="block text-muted-foreground">{t("food_deleted")}</span> : null}
    </Use>
  );
}
