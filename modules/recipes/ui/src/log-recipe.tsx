"use client";
// "Log a meal" of a recipe: reading it, asking about food past its date before anything else (D7a), then the form.
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { useId, useState } from "react";
import type { FoodViewWire } from "@gramstock/catalog-contract/wire";
import type { CookRequest, UsedLine } from "@gramstock/recipes-contract/inputs";
import type { CookPlanWire, RecipeViewWire } from "@gramstock/recipes-contract/wire";
import { addDays, type LocalDate } from "@gramstock/shared/dates";
import { CookId, newId, PackageId, PlanEntryId, type FoodId, type MealSlotId, type PersonId, type RecipeId } from "@gramstock/shared/ids";
import { parsePrintedDate, PrintedDateError, type PrintedDateErrorCode } from "@gramstock/shared/printed-date";
import { Alert, AlertDescription } from "@gramstock/ui/components/alert";
import { Button } from "@gramstock/ui/components/button";
import { Skeleton } from "@gramstock/ui/components/skeleton";
import { useRecipesApi } from "./api.tsx";
import { amountFromZero, defaultDate, difference, printedDateText } from "./cook-model.ts";
import { clearTicks } from "./cook-ticks.ts";
import { errorMessage, recipesErrorOf } from "./errors.ts";
import type { FoodChoice } from "./food-picker.tsx";
import { isDish, useFoodName } from "./foods.ts";
import { numberText } from "./format.ts";
import { ExtraFoods, FoodRows, type FoodsProps } from "./log-foods.tsx";
import { Chosen, Field, LogHeader, PAGE, type LogMealProps } from "./log-parts.tsx";
import { filledRow, stopOf, usedOf, type RowState, type Stop, type TypedLine } from "./log-model.ts";
import { EatenNow, LeftoverCard, Made, WhoAte, type Eater } from "./log-side.tsx";
import type { RecipesMessages } from "./messages.ts";
import { PastDateQuestions, PastDateWarning, pastOf, useAnsweredPlan, type AnsweredPlan } from "./past-dates.tsx";

const SELECT = "h-11 w-full min-w-0 rounded-lg border border-input bg-background px-2.5 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60 md:text-sm";

type Props = Omit<LogMealProps, "recipeId" | "make"> & { readonly t: RecipesMessages; readonly id: RecipeId; readonly target: number | null; readonly clear: () => void };

export function LogForRecipe(props: Props) {
  const { t } = props;
  const api = useRecipesApi();
  const recipe = useQuery(api.recipes.getRecipe.queryOptions({ input: { id: props.id } }));
  const gate = useAnsweredPlan(props.id, props.target);
  const { plan } = gate;
  // Shown once, the form stays under a question that turns up later, so that nothing typed is lost.
  const [opened, setOpened] = useState(false);
  const [saved, setSaved] = useState(false);
  const asking = !saved && gate.state !== "ready";
  if (!opened && plan.data !== undefined && !asking) {
    setOpened(true);
  }
  // Only a read that never succeeded takes the screen away: what was typed stays while a refetch fails.
  const failed = [recipe, plan].find((query) => query.isError && query.data === undefined);
  if (failed !== undefined) {
    const refusal = recipesErrorOf(failed.error);
    return (
      <section className={PAGE}>
        <LogHeader t={t} back={null} />
        <Alert variant="destructive">
          <AlertDescription>{refusal === null ? t("recipe_failed") : errorMessage(t, failed.error, { recipe: () => "…", food: () => "…" })}</AlertDescription>
        </Alert>
        <div className="flex gap-2">
          <Button type="button" variant="outline" className="h-11 px-4" onClick={() => { void failed.refetch(); }}>{t("retry")}</Button>
          <Button type="button" variant="outline" className="h-11 px-4" onClick={props.clear}>{t("log_clear")}</Button>
        </div>
      </section>
    );
  }
  if (recipe.data === undefined || plan.data === undefined) {
    return (
      <section className={PAGE} role="status">
        <span className="sr-only">{t("loading")}</span>
        <Skeleton className="h-9 w-64" />
        <Skeleton className="h-64 w-full" />
      </section>
    );
  }
  return (
    <>
      {asking ? <PastDateQuestions t={t} locale={props.locale} name={recipe.data.recipe.name} back={`/recipes/${props.id}`} gate={gate} /> : null}
      {opened ? (
        <div hidden={asking} className={asking ? undefined : "contents"}>
          <Form {...props} view={recipe.data} first={plan.data} gate={gate} onCooked={() => { setSaved(true); }} />
        </div>
      ) : null}
    </>
  );
}

/** The meal of the plan that saving marks cooked: the one asked for, or one of today's of this recipe in the slot. */
function plannedMeal(props: Props, slot: MealSlotId | null) {
  const { plan } = props;
  const open = (plan?.meals ?? []).filter((meal) => meal.recipe_id === props.id && !meal.done);
  const asked = open.find((meal) => meal.entry_id === props.entryId);
  if (asked !== undefined) {
    return { asked: true, meal: asked };
  }
  const today = open.filter((meal) => meal.date === plan?.today);
  return { asked: false, meal: slot === null ? today[0] : today.find((meal) => meal.slot_id === slot) };
}

function Form(props: Props & { view: RecipeViewWire; first: CookPlanWire; gate: AnsweredPlan; onCooked: () => void }) {
  const { t, locale, view, first, gate, plan } = props;
  const api = useRecipesApi();
  const queries = useQueryClient();
  const nameOf = useFoodName(locale);
  const boxId = useId();
  const [cookId] = useState(() => newId(CookId));
  const [packageId] = useState(() => newId(PackageId));
  const [entryId] = useState(() => newId(PlanEntryId));
  // Only what the person has changed is kept: the rest follows what the plan says.
  const [changed, setChanged] = useState<ReadonlyMap<FoodId, RowState>>(new Map());
  const [extra, setExtra] = useState<readonly TypedLine[]>([]);
  const [typedSlot, setSlot] = useState<MealSlotId | null>(null);
  const [typedMade, setMade] = useState<string | null>(null);
  const [eatenNow, setEatenNow] = useState("");
  const [askedFrozen, setFrozen] = useState<boolean | null>(null);
  const [typedDate, setDate] = useState<string | null>(null);
  const [saveWeight, setSaveWeight] = useState(false);
  const [ate, setAte] = useState<ReadonlyMap<PersonId, string>>(new Map());
  const [weighed, setWeighed] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  // A request that may or may not have arrived: sent again as it was, unless something is changed first.
  const [unanswered, setUnanswered] = useState<CookRequest | null>(null);
  const edited = () => { setUnanswered(null); };

  const rows = first.rows.map((row) => ({ row, food_id: row.food_id, state: changed.get(row.food_id) ?? filledRow(row) }));
  const used: UsedLine[] = usedOf(rows, extra);
  const touched = changed.size > 0 || extra.length > 0;
  const typedPlan = useQuery({
    ...api.recipes.planCook.queryOptions({ input: { id: props.id, target_g: props.target, without: gate.leave, used } }),
    enabled: touched,
    placeholderData: keepPreviousData,
    retry: false,
  });
  const current = touched ? (typedPlan.data ?? first) : first;
  // D7a: a change can make the cook take a package that hasn't been asked about.
  const pending = pastOf(current).filter((entry) => !gate.use.includes(entry.package.id) && !gate.leave.includes(entry.package.id));
  const held = new Map([...first.held, ...current.held].map((entry) => [entry.food_id, entry]));
  const stock = current.stock;

  const listed = useQuery(api.catalog.listFoods.queryOptions());
  const named = [
    ...new Set<FoodId>([
      ...first.rows.flatMap((row) => [row.food_id, ...(row.fill === null ? [] : [row.fill.food_id]), ...row.choices.map((choice) => choice.food_id)]),
      ...used.map((line) => line.food_id),
      ...pending.map((entry) => entry.package.product_id),
    ]),
  ].sort();
  // Named apart from the list, which leaves out deleted foods.
  const lookedUp = useQuery({ ...api.catalog.getFoods.queryOptions({ input: { ids: named } }), enabled: named.length > 0, placeholderData: keepPreviousData });
  const views = new Map<FoodId, FoodViewWire>([...(listed.data ?? []), ...(lookedUp.data ?? [])].map((food) => [food.food.id, food]));
  const foodName = (id: FoodId) => {
    const food = views.get(id);
    return food === undefined ? "…" : nameOf(food);
  };
  const choices: FoodChoice[] = (listed.data ?? [])
    .filter((food) => food.kind === "product" && food.food.id !== view.recipe.output_food_id)
    .map((food) => ({ food: { kind: "existing", id: food.food.id }, kind: isDish(food) ? "recipe" : "product", label: nameOf(food), name: food.food.name }));

  const { asked, meal: atSlot } = plannedMeal(props, typedSlot);
  const slot = asked ? (atSlot?.slot_id ?? null) : (typedSlot ?? atSlot?.slot_id ?? null);
  const planned = atSlot;
  const day = planned?.date ?? plan?.today ?? null;

  const madeText = typedMade ?? (first.target_g === null ? "" : String(Math.round(first.target_g)));
  const made = amountFromZero(madeText);
  // E2: offered while the weight is still an estimate, and only for a batch of the recipe's own size.
  const canSaveWeight = !view.recipe.no_cooking && (first.finished.estimated || first.finished.weight_g === null) && first.target_g === first.finished.weight_g;

  const leftovers = stock === null || stock.leftovers.not_stocked ? null : stock.leftovers;
  const eaters: Eater[] = (plan?.people ?? []).map((person) => {
    const before = planned?.portions.find((portion) => portion.person_id === person.person_id);
    return { ...person, text: ate.get(person.person_id) ?? (before === undefined ? "" : numberText(before.grams, locale)) };
  });
  // An empty box, or a 0, is someone who didn't eat.
  const amounts = eaters.map((eater) => ({ person_id: eater.person_id, grams: eater.text.trim() === "" ? 0 : amountFromZero(eater.text) }));
  // In thousandths, so that the sum is exact.
  const sum = amounts.some((row) => row.grams === null) ? null : amounts.reduce((total, row) => total + Math.round((row.grams ?? 0) * 1000), 0) / 1000;
  const eaten = plan !== null ? sum : eatenNow === "" ? (leftovers === null ? 0 : null) : amountFromZero(eatenNow);
  const eatenMissing = plan === null && leftovers !== null && eatenNow === "";
  const left = made !== null && made > 0 && eaten !== null && !eatenMissing && eaten <= made ? difference(made, eaten) : null;
  const over = made !== null && eaten !== null && eaten > made;
  const keeps = leftovers !== null && left !== null && left > 0;

  const frozen = askedFrozen ?? leftovers?.usually_frozen ?? false;
  const worked = leftovers === null ? null : defaultDate(leftovers, frozen);
  const dated = leftovers !== null && leftovers.date_type !== "none";
  const dateText = typedDate ?? (worked === null || leftovers === null ? "" : printedDateText(worked.date, leftovers.date_order));
  const read = ((): { date: LocalDate | null; error: PrintedDateErrorCode | null } => {
    if (typedDate === null) {
      return { date: worked?.date ?? null, error: null };
    }
    if (typedDate.trim() === "" || leftovers === null) {
      return { date: null, error: null };
    }
    try {
      return { date: parsePrintedDate(typedDate, leftovers.date_order), error: null };
    } catch (error) {
      if (error instanceof PrintedDateError) {
        return { date: null, error: error.code };
      }
      throw error;
    }
  })();

  // Nobody eating a batch puts nothing new on the plan; a planned meal is marked cooked all the same.
  const adds = plan !== null && planned === undefined && sum !== null && sum > 0;
  const stop: Stop | null = stopOf({ rows, extra, made, eaten, eatenMissing, slotMissing: adds && slot === null, dateMissing: keeps && dated && read.date === null });

  const back = asked ? { href: `/plan?date=${encodeURIComponent(day ?? "")}`, label: t("cooked_back_plan") } : { href: `/recipes/${props.id}`, label: view.recipe.name };

  const cook = useMutation(
    api.recipes.cookRecipe.mutationOptions({
      onSuccess: async (_, request) => {
        props.onCooked();
        clearTicks(props.id);
        gate.forget();
        await queries.invalidateQueries();
        props.onSaved(props.id, request.meal === null || request.meal === undefined ? null : day);
      },
      onError: (error) => {
        setFailure(error);
        if (recipesErrorOf(error) !== null) {
          setUnanswered(null);
          void gate.plan.refetch();
          if (touched) {
            void typedPlan.refetch();
          }
        }
      },
    }),
  );

  const meal = (): CookRequest["meal"] => {
    const who = amounts.flatMap((row) => (row.grams === null || row.grams === 0 ? [] : [{ person_id: row.person_id, grams: row.grams }]));
    if (planned !== undefined) {
      return { entry_id: planned.entry_id, eaten: who, plates_weighed: weighed };
    }
    return adds && slot !== null ? { entry_id: entryId, eaten: who, plates_weighed: weighed, add: { date: plan.today, slot_id: slot } } : null;
  };

  const send = () => {
    setFailure(null);
    let request = unanswered;
    if (request === null) {
      // The plan being worked out for what was just typed may still take a package to ask about.
      if (stop !== null || made === null || eaten === null || (touched && typedPlan.isFetching)) {
        return;
      }
      request = {
        id: cookId,
        recipe_id: props.id,
        made_g: made,
        eaten_g: eaten,
        save_finished_weight: canSaveWeight && saveWeight,
        used,
        target_g: props.target,
        without: [...gate.leave],
        past_date_ok: [...gate.use],
        meal: meal(),
        leftovers: keeps ? { package_id: packageId, frozen, date: dated ? read.date : null, date_is_default: dated && typedDate === null } : null,
      };
      setUnanswered(request);
    }
    cook.mutate(request);
  };

  const foods: FoodsProps = { t, locale, views, name: foodName, choices, choicesLoading: listed.isPending, choicesFailed: listed.isError, plan: current, held };
  const reason = stop === null ? null : reasonOf(t, stop, foodName, locale);
  const dayLabel = (date: string) => {
    const short = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
    return date === plan?.today ? t("log_today", { date: short }) : plan && date === addDays(plan.today, 1) ? t("log_tomorrow", { date: short }) : short;
  };
  const slotName = plan?.slots.find((each) => each.id === slot)?.name ?? "";

  return (
    <>
      {pending.length === 0 || cook.isSuccess ? null : <PastDateQuestions t={t} locale={locale} name={view.recipe.name} back={back.href} gate={{ ...gate, pending, short: [], settling: false, state: "asking" }} />}
      <form
        hidden={pending.length > 0 && !cook.isSuccess}
        className={pending.length > 0 && !cook.isSuccess ? undefined : "flex flex-1 flex-col"}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          send();
        }}
      >
        <section className={`${PAGE} flex-1`}>
          <LogHeader t={t} back={{ ...back, onLeave: gate.forget }} />
          {failure === null ? null : (
            <Alert variant="destructive">
              <AlertDescription>{errorMessage(t, failure, { recipe: () => view.recipe.name, food: foodName })}</AlertDescription>
            </Alert>
          )}
          <PastDateWarning t={t} locale={locale} entries={pastOf(current)} />
          <div className="grid items-start gap-4 md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)]">
            <Field label={t("log_what")} hint={planned === undefined ? t("log_what_hint") : planned.date === plan?.today ? t("log_planned", { slot: slotName }) : t("log_planned_day", { day: dayLabel(planned.date), slot: slotName })}>
              <Chosen t={t} name={view.recipe.name} clear={() => { gate.forget(); props.clear(); }} />
            </Field>
            {plan === null || day === null ? null : (
              <>
                <Field label={t("log_day")} htmlFor={`${boxId}-day`} hint={t("log_day_hint")}>
                  <select id={`${boxId}-day`} className={SELECT} value={day} disabled onChange={() => undefined}>
                    <option value={day}>{dayLabel(day)}</option>
                  </select>
                </Field>
                <Field label={t("log_meal")} htmlFor={`${boxId}-meal`} hint={t("log_meal_hint")}>
                  <select id={`${boxId}-meal`} className={SELECT} value={slot ?? ""} disabled={asked} onChange={(event) => { edited(); setSlot(plan.slots.find((each) => each.id === event.target.value)?.id ?? null); }}>
                    <option value="">{t("log_meal_choose")}</option>
                    {plan.slots.map((each) => <option key={each.id} value={each.id}>{each.name}</option>)}
                  </select>
                </Field>
              </>
            )}
          </div>
          <div className="@container">
            <div className="grid items-start gap-6 @min-[52rem]:grid-cols-[minmax(0,1.9fr)_minmax(0,1fr)]">
              <div className="@container flex min-w-0 flex-col gap-3">
                <h2 className="font-medium">{t(stock === null ? "log_foods" : "log_stock")}</h2>
                <p className="text-sm text-muted-foreground">{t("log_stock_hint")}</p>
                <FoodRows {...foods} rows={rows} change={(food, state) => { edited(); setChanged((before) => new Map(before).set(food, state)); }} />
                <ExtraFoods {...foods} extra={extra} taken={[...rows.flatMap((row) => row.state.lines), ...extra].map((line) => line.food_id)} change={(next) => { edited(); setExtra(next); }} />
              </div>
              <div className="flex w-full max-w-md min-w-0 flex-col gap-5">
                <Made t={t} value={madeText} invalid={madeText !== "" && (made === null || made === 0)} saveWeight={canSaveWeight ? saveWeight : null} onChange={(value) => { edited(); setMade(value); }} onSaveWeight={(value) => { edited(); setSaveWeight(value); }} />
                {plan === null ? (
                  leftovers === null ? null : <EatenNow t={t} value={eatenNow} over={over} onChange={(value) => { edited(); setEatenNow(value); }} />
                ) : (
                  <WhoAte t={t} locale={locale} eaters={eaters} left={left} over={over} weighed={weighed} onAte={(person, text) => { edited(); setAte((before) => new Map(before).set(person, text)); }} onWeighed={(value) => { edited(); setWeighed(value); }} />
                )}
                {!keeps ? null : (
                  <LeftoverCard
                    t={t}
                    locale={locale}
                    dish={view.recipe.name}
                    amount={left}
                    frozen={frozen}
                    dated={!dated ? null : { useBy: leftovers.date_type === "use_by", text: dateText, order: leftovers.date_order, date: read.date, error: read.error, typed: typedDate !== null, days: worked?.days ?? null }}
                    onFrozen={(value) => { edited(); setFrozen(value); }}
                    onDate={(value) => { edited(); setDate(value); }}
                  />
                )}
              </div>
            </div>
          </div>
        </section>
        <div className="sticky bottom-14 z-10 flex flex-wrap items-center justify-between gap-3 border-t bg-background p-4 md:bottom-0 md:px-6">
          <p role="status" className="text-sm text-muted-foreground">{reason === null ? t(stock === null ? "cooked_footer_no_stock" : "cooked_footer") : t("log_cant", { reason })}</p>
          <div className="ms-auto flex gap-2">
            <Button asChild variant="outline" className="h-11 px-4">
              <a href={back.href} onClick={gate.forget}>{t("cancel")}</a>
            </Button>
            <Button type="submit" className="h-11 px-4" disabled={(stop !== null && unanswered === null) || cook.isPending || cook.isSuccess}>
              <Check className="size-4" aria-hidden="true" />
              {t(cook.isPending ? "saving" : "log_save")}
            </Button>
          </div>
        </div>
      </form>
    </>
  );
}

function reasonOf(t: RecipesMessages, stop: Stop, name: (id: FoodId) => string, locale: string): string {
  switch (stop.kind) {
    case "choose":
      return t("log_stop_choose", { name: name(stop.food_id).toLocaleLowerCase(locale) });
    case "amount":
      return t("log_stop_amount", { name: name(stop.food_id) });
    case "no_food":
    case "made":
    case "ate":
    case "over":
    case "slot":
    case "date":
      return t(`log_stop_${stop.kind}`);
  }
}
