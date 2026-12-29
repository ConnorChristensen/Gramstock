"use client";
// F8, F15: the form of "Log a meal", for a recipe, a template or a meal that only has a name. The cook's ID, the leftovers'
// package ID and a new meal's are kept while it is open, so sending it twice cooks once (ERD rule 6.8).
import { keepPreviousData, skipToken, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { useId, useState } from "react";
import type { FoodViewWire } from "@gramstock/catalog-contract/wire";
import type { CookRequest, LogMealRequest, UsedLine } from "@gramstock/recipes-contract/inputs";
import type { TemplateMeal, TemplateView } from "@gramstock/recipes-contract/inputs";
import type { MealPlanWire, RecipeViewWire } from "@gramstock/recipes-contract/wire";
import { addDays, type LocalDate } from "@gramstock/shared/dates";
import { CookId, FoodId, newId, PackageId, PlanEntryId, RecipeId, type MealSlotId, type PersonId } from "@gramstock/shared/ids";
import { parsePrintedDate, PrintedDateError, type PrintedDateErrorCode } from "@gramstock/shared/printed-date";
import { Alert, AlertDescription } from "@gramstock/ui/components/alert";
import { Button } from "@gramstock/ui/components/button";
import { useRecipesApi } from "./api.tsx";
import { amountFromZero, defaultDate, difference, printedDateText } from "./cook-model.ts";
import { clearTicks } from "./cook-ticks.ts";
import { errorMessage, recipesErrorOf } from "./errors.ts";
import type { FoodChoice } from "./food-picker.tsx";
import { isDish, partName, useFoodName } from "./foods.ts";
import { amountText, numberText } from "./format.ts";
import { ExtraFoods, FoodRows, type FoodsProps } from "./log-foods.tsx";
import { filledRow, recipeRow, stopOf, typedLine, usedOf, type LogRow, type RowState, type Stop, type TypedLine } from "./log-model.ts";
import { NameBox } from "./log-name.tsx";
import { Chosen, Field, LogHeader, PAGE, type LogMealPlan, type LogMealProps, type Source } from "./log-parts.tsx";
import { EatenNow, LeftoverCard, Made, WhoAte, type Eater } from "./log-side.tsx";
import type { RecipesMessages } from "./messages.ts";
import { PastDateQuestions, PastDateWarning, pastOf, type AnsweredPlan } from "./past-dates.tsx";

const SELECT = "h-11 w-full min-w-0 rounded-lg border border-input bg-background px-2.5 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60 md:text-sm";

export type LogFormProps = Pick<LogMealProps, "locale" | "plan" | "entryId" | "onSaved"> & {
  readonly t: RecipesMessages;
  /** What the meal is filled from; null for one that only has a name. */
  readonly from:
    | { readonly kind: "recipe"; readonly view: RecipeViewWire; readonly target: number | null }
    | { readonly kind: "template"; readonly view: TemplateView; readonly groups: TemplateMeal["groups"] }
    | null;
  /** The plan before anything is changed. */
  readonly first: MealPlanWire;
  readonly gate: AnsweredPlan;
  readonly choose: (source: Source) => void;
  readonly clear: () => void;
  readonly onCooked: () => void;
};

type Sending = { readonly kind: "recipe"; readonly input: CookRequest } | { readonly kind: "named"; readonly input: LogMealRequest };

/** F15: how many days before today a meal can be logged for, as the host has it. */
const DAYS_BACK = 6;

/** The meal of the plan that saving marks cooked: the one asked for, or one of this recipe on the day, in the slot. */
function plannedMeal(plan: LogMealPlan | null, recipe: RecipeId | null, entry: string | null, day: LocalDate | null, slot: MealSlotId | null) {
  const open = (plan?.meals ?? []).filter((meal) => meal.recipe_id === recipe && !meal.done);
  const asked = open.find((meal) => meal.entry_id === entry);
  if (asked !== undefined) {
    return { asked: true, meal: asked };
  }
  const thatDay = open.filter((meal) => meal.date === day);
  return { asked: false, meal: slot === null ? thatDay[0] : thatDay.find((meal) => meal.slot_id === slot) };
}

export function LogForm(props: LogFormProps) {
  const { t, locale, first, gate, plan } = props;
  const { from } = props;
  const view = from?.kind === "recipe" ? from.view : null;
  const template = from?.kind === "template" ? from.view : null;
  const id = view?.recipe.id ?? null;
  const target = from?.kind === "recipe" ? from.target : null;
  const api = useRecipesApi();
  const queries = useQueryClient();
  const nameOf = useFoodName(locale);
  const boxId = useId();
  const [cookId] = useState(() => newId(CookId));
  const [packageId] = useState(() => newId(PackageId));
  const [entryId] = useState(() => newId(PlanEntryId));
  // A meal from a template, or without a recipe, gets one of its own, under IDs that are new again after a refusal, which deleted it.
  const [own, setOwn] = useState(() => ({ recipe_id: newId(RecipeId), output_food_id: newId(FoodId) }));
  const [typedName, setName] = useState("");
  // Only what the person has changed is kept: the rest follows what the plan says.
  const [changed, setChanged] = useState<ReadonlyMap<string, RowState>>(new Map());
  const [extra, setExtra] = useState<readonly TypedLine[]>([]);
  const [typedSlot, setSlot] = useState<MealSlotId | null>(null);
  const [typedDay, setDay] = useState<LocalDate | null>(null);
  const [typedMade, setMade] = useState<string | null>(null);
  const [eatenNow, setEatenNow] = useState("");
  const [askedFrozen, setFrozen] = useState<boolean | null>(null);
  const [typedDate, setDate] = useState<string | null>(null);
  const [saveWeight, setSaveWeight] = useState(false);
  const [ate, setAte] = useState<ReadonlyMap<PersonId, string>>(new Map());
  const [weighed, setWeighed] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  // A request that may or may not have arrived: sent again as it was, unless something is changed first.
  const [unanswered, setUnanswered] = useState<Sending | null>(null);
  const edited = () => { setUnanswered(null); };

  // The foods' names and measures, which the rows are worded with.
  const listed = useQuery(api.catalog.listFoods.queryOptions());
  const templateFoods = [...new Set((template?.parts ?? []).flatMap((part) => part.rows.flatMap((row) => [row.food_id, ...row.ticked])))].sort();
  const templateLooked = useQuery({ ...api.catalog.getFoods.queryOptions({ input: { ids: templateFoods } }), enabled: templateFoods.length > 0, placeholderData: keepPreviousData });
  const groupNames = new Map((templateLooked.data ?? []).map((food) => [food.food.id, nameOf(food)]));
  const held = new Map(first.held.map((entry) => [entry.food_id, entry]));

  /** A group of the template as a row: what there is to ask of it, and what it starts with. */
  const groupRow = (group: TemplateMeal["groups"][number]): LogRow[] => {
    const part = template?.parts.find((each) => each.id === group.part_id);
    if (part === undefined) {
      return [];
    }
    const filled = group.choices.find((choice) => choice.food_id === group.fill);
    return [{
      key: group.part_id,
      for_food: null,
      name: partName(part, groupNames),
      // Said once the foods are read, which say its unit.
      want: null,
      // One person's amount. A food the person picks has its amount typed: nothing says what they used.
      fill: filled === undefined ? null : typedLine(filled.food_id, filled.amount_each),
      choices: group.choices.map((choice) => ({ food_id: choice.food_id, text: "", in_stock: choice.in_stock })),
      other: "",
    }];
  };
  // A recipe's row goes by its food's name and unit, which are read below.
  const recipeRows = first.rows.map((row) => recipeRow(row, "", "", held));
  const asRows = from?.kind === "template" ? from.groups.flatMap(groupRow) : recipeRows;
  const unnamedRows = asRows.map((row) => ({ row, state: changed.get(row.key) ?? filledRow(row) }));
  const used: UsedLine[] = usedOf(unnamedRows.map(({ row, state }) => ({ for_food: row.for_food, state })), extra);
  const touched = changed.size > 0 || extra.length > 0;
  const cookPlan = useQuery({
    ...api.recipes.planCook.queryOptions({ input: id === null ? skipToken : { id, target_g: target, without: gate.leave, used } }),
    enabled: touched && id !== null,
    placeholderData: keepPreviousData,
    retry: false,
  });
  // A group that is filled in has something to plan before anything is typed.
  const planning = id === null ? used.length > 0 : touched;
  const mealPlan = useQuery({
    ...api.recipes.planMeal.queryOptions({ input: id === null ? { used: used.map(({ food_id, amount }) => ({ food_id, amount })), without: gate.leave } : skipToken }),
    enabled: planning && id === null,
    placeholderData: keepPreviousData,
    retry: false,
  });
  const typedPlan = id === null ? mealPlan : cookPlan;
  const current: MealPlanWire = planning ? (typedPlan.data ?? first) : first;
  // The plan being worked out for what was just typed may still take a package to ask about, so Save waits for it.
  const working = planning && typedPlan.isFetching;
  // D7a: a change can make the cook take a package that hasn't been asked about.
  const pending = pastOf(current).filter((entry) => !gate.use.includes(entry.package.id) && !gate.leave.includes(entry.package.id));
  for (const entry of current.held) {
    held.set(entry.food_id, entry);
  }
  const stock = current.stock;

  const named = [
    ...new Set<FoodId>([
      ...first.rows.flatMap((row) => [row.food_id, ...(row.fill === null ? [] : [row.fill.food_id]), ...row.choices.map((choice) => choice.food_id)]),
      ...asRows.flatMap((row) => [...(row.for_food === null ? [] : [row.for_food]), ...row.choices.map((choice) => choice.food_id)]),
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
  const measureOf = (food: FoodId) => views.get(food)?.food.measure ?? "g";
  /** What a row of the recipe or a group of the template says under its name; a group says it only if all its foods agree. */
  const worded = (row: LogRow): LogRow => {
    if (row.for_food !== null) {
      const amount = first.rows.find((each) => each.food_id === row.for_food)?.amount ?? 0;
      return { ...row, name: foodName(row.for_food), want: t("log_recipe_amount", { amount: amountText(amount, measureOf(row.for_food), locale) }) };
    }
    const offered = from?.kind === "template" ? (from.groups.find((group) => group.part_id === row.key)?.choices ?? []) : [];
    const said = new Set(offered.map((choice) => amountText(choice.amount_each, measureOf(choice.food_id), locale)));
    const [only, second] = said;
    return { ...row, want: only === undefined || second !== undefined ? null : t("log_per_person", { amount: only }) };
  };
  const rows = unnamedRows.map(({ row, state }) => ({ row: worded(row), state }));
  const choices: FoodChoice[] = (listed.data ?? [])
    .filter((food) => food.kind === "product" && food.food.id !== view?.recipe.output_food_id)
    .map((food) => ({ food: { kind: "existing", id: food.food.id }, kind: isDish(food) ? "recipe" : "product", label: nameOf(food), name: food.food.name }));

  const name = view?.recipe.name ?? template?.template.name ?? typedName.trim();
  const { asked, meal: atSlot } = plannedMeal(plan, id, props.entryId, typedDay ?? plan?.today ?? null, typedSlot);
  const slot = asked ? (atSlot?.slot_id ?? null) : (typedSlot ?? atSlot?.slot_id ?? null);
  const planned = atSlot;
  const day = planned?.date ?? typedDay ?? plan?.today ?? null;
  // A planned meal that was asked for keeps its day.
  const days = plan === null || day === null ? [] : asked ? [day] : Array.from({ length: DAYS_BACK + 1 }, (_, back) => addDays(plan.today, -back));

  // Without a recipe it starts as what went in weighs, a millilitre counting as a gram; in thousandths, to be exact.
  const total = used.reduce((sum, line) => sum + Math.round(line.amount * 1000), 0) / 1000;
  const madeText = typedMade ?? (view === null ? (total === 0 ? "" : numberText(total, locale)) : first.target_g === null ? "" : String(Math.round(first.target_g)));
  const made = amountFromZero(madeText);
  // E2: offered while the weight is still an estimate, and only for a batch of the recipe's own size.
  const canSaveWeight = view !== null && !view.recipe.no_cooking && (first.finished.estimated || first.finished.weight_g === null) && first.target_g === first.finished.weight_g;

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
  // Leftovers of an earlier day are a day older for each day since, so they are dated from it.
  const worked = leftovers === null ? null : defaultDate(leftovers, frozen, day !== null && day < leftovers.today ? day : leftovers.today);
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
  const nobody = from === null && sum === 0;
  const stop: Stop | null = stopOf({ unnamed: name === "", nobody, rows: rows.map(({ row, state }) => ({ name: row.name, state })), extra, made, eaten, eatenMissing, slotMissing: adds && slot === null, dateMissing: keeps && dated && read.date === null });

  const toPlan = { href: day === null ? "/plan" : `/plan?date=${encodeURIComponent(day)}`, label: t("cooked_back_plan") };
  const back = asked || from === null ? toPlan : { href: from.kind === "recipe" ? `/recipes/${from.view.recipe.id}` : `/recipes/templates/${from.view.template.id}`, label: name };

  const callbacks = {
    onSuccess: async (saved: { readonly recipe_id: RecipeId }, request: { readonly meal?: unknown }) => {
      props.onCooked();
      if (id !== null) {
        clearTicks(id);
      }
      gate.forget();
      await queries.invalidateQueries();
      props.onSaved(saved.recipe_id, request.meal === null || request.meal === undefined ? null : day);
    },
    onError: (error: unknown) => {
      setFailure(error);
      if (recipesErrorOf(error) !== null) {
        setUnanswered(null);
        setOwn({ recipe_id: newId(RecipeId), output_food_id: newId(FoodId) });
        void gate.plan.refetch();
        if (planning) {
          void typedPlan.refetch();
        }
      }
    },
  };
  const cook = useMutation(api.recipes.cookRecipe.mutationOptions(callbacks));
  const log = useMutation(api.recipes.logMeal.mutationOptions(callbacks));
  const saving = cook.isPending || log.isPending;
  const done = cook.isSuccess || log.isSuccess;

  const who = () => amounts.flatMap((row) => (row.grams === null || row.grams === 0 ? [] : [{ person_id: row.person_id, grams: row.grams }]));
  const added = () => (adds && slot !== null ? { entry_id: entryId, eaten: who(), plates_weighed: weighed, add: { date: day ?? plan.today, slot_id: slot } } : null);

  /** What Save sends: a cook of the recipe, or a meal of its own. Null while something is still to be put right. */
  const requestOf = (): Sending | null => {
    if (stop !== null || made === null || eaten === null || working) {
      return null;
    }
    const common = {
      id: cookId,
      made_g: made,
      eaten_g: eaten,
      without: [...gate.leave],
      past_date_ok: [...gate.use],
      leftovers: keeps ? { package_id: packageId, frozen, date: dated ? read.date : null, date_is_default: dated && typedDate === null } : null,
    };
    if (id === null) {
      const meal = added();
      // A meal that only has a name needs one on the plan.
      return from === null && meal === null ? null : { kind: "named", input: { ...common, ...own, name, template_id: template?.template.id ?? null, used: used.map(({ food_id, amount }) => ({ food_id, amount })), meal } };
    }
    const meal = planned === undefined ? added() : { entry_id: planned.entry_id, eaten: who(), plates_weighed: weighed };
    return { kind: "recipe", input: { ...common, recipe_id: id, save_finished_weight: canSaveWeight && saveWeight, used, target_g: target, meal } };
  };

  const send = () => {
    setFailure(null);
    const request = unanswered ?? requestOf();
    if (request === null) {
      return;
    }
    setUnanswered(request);
    if (request.kind === "recipe") {
      cook.mutate(request.input);
    } else {
      log.mutate(request.input);
    }
  };

  const foods: FoodsProps = { t, locale, views, name: foodName, choices, choicesLoading: listed.isPending, choicesFailed: listed.isError, plan: current, held };
  const reason = stop === null ? null : reasonOf(t, stop, foodName, locale);
  const sourceKind = from?.kind ?? "recipe";
  const dayLabel = (date: LocalDate) => {
    const written = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, { ...options, timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
    const short = written({ day: "numeric", month: "short" });
    if (plan === null) {
      return short;
    }
    if (date === plan.today) {
      return t("log_today", { date: short });
    }
    if (date === addDays(plan.today, -1)) {
      return t("log_yesterday", { date: short });
    }
    return date === addDays(plan.today, 1) ? t("log_tomorrow", { date: short }) : written({ weekday: "short", day: "numeric", month: "short" });
  };
  const slotName = plan?.slots.find((each) => each.id === slot)?.name ?? "";

  return (
    <>
      {pending.length === 0 || done ? null : <PastDateQuestions t={t} locale={locale} name={name || t("log_title")} back={back.href} gate={{ ...gate, pending, short: [], settling: false, state: "asking" }} />}
      <form
        hidden={pending.length > 0 && !done}
        className={pending.length > 0 && !done ? undefined : "flex flex-1 flex-col"}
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
              <AlertDescription>{errorMessage(t, failure, { recipe: () => name, food: foodName })}</AlertDescription>
            </Alert>
          )}
          <PastDateWarning t={t} locale={locale} entries={pastOf(current)} />
          <div className="grid items-start gap-4 md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)]">
            {from === null ? (
              <NameBox t={t} locale={locale} named name={typedName} onChange={(value) => { edited(); setName(value); }} choose={(source) => { gate.forget(); props.choose(source); }} />
            ) : (
              <Field label={t("log_what")} hint={from.kind === "template" ? t("log_what_hint_template") : planned === undefined ? t(plan === null ? "log_what_hint_recipe" : "log_what_hint") : planned.date === plan?.today ? t("log_planned", { slot: slotName }) : t("log_planned_day", { day: dayLabel(planned.date), slot: slotName })}>
                <Chosen t={t} kind={sourceKind} name={name} clear={() => { gate.forget(); props.clear(); }} />
              </Field>
            )}
            {plan === null || day === null ? null : (
              <>
                <Field label={t("log_day")} htmlFor={`${boxId}-day`} hint={t("log_day_hint")}>
                  <select id={`${boxId}-day`} className={SELECT} value={day} disabled={asked} onChange={(event) => { edited(); setDay(days.find((each) => each === event.target.value) ?? null); }}>
                    {days.map((each) => <option key={each} value={each}>{dayLabel(each)}</option>)}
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
                <h2 className="font-medium">{t(stock === null ? "log_foods" : "log_stock")}{from === null ? <span aria-hidden="true">{" *"}</span> : null}</h2>
                <p className="text-sm text-muted-foreground">{t(from === null ? "log_named_hint" : from.kind === "template" ? "log_template_hint" : "log_stock_hint")}</p>
                {from === null ? null : <FoodRows {...foods} rows={rows} change={(food, state) => { edited(); setChanged((before) => new Map(before).set(food, state)); }} />}
                <ExtraFoods {...foods} heading={from !== null} extra={extra} taken={[...rows.flatMap((row) => row.state.lines), ...extra].map((line) => line.food_id)} change={(next) => { edited(); setExtra(next); }} />
              </div>
              <div className="flex w-full max-w-md min-w-0 flex-col gap-5">
                <Made t={t} value={madeText} invalid={madeText !== "" && (made === null || made === 0)} hint={madeHint(t, locale, view === null, typedMade !== null, total)} saveWeight={canSaveWeight ? saveWeight : null} onChange={(value) => { edited(); setMade(value); }} onSaveWeight={(value) => { edited(); setSaveWeight(value); }} />
                {plan === null ? (
                  leftovers === null ? null : <EatenNow t={t} value={eatenNow} over={over} onChange={(value) => { edited(); setEatenNow(value); }} />
                ) : (
                  <WhoAte t={t} locale={locale} eaters={eaters} left={left} over={over} weighed={weighed} onAte={(person, text) => { edited(); setAte((before) => new Map(before).set(person, text)); }} onWeighed={(value) => { edited(); setWeighed(value); }} />
                )}
                {!keeps || name === "" ? null : (
                  <LeftoverCard
                    t={t}
                    locale={locale}
                    dish={name}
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
            <Button type="submit" className="h-11 px-4" disabled={(unanswered === null && (stop !== null || working)) || saving || done}>
              <Check className="size-4" aria-hidden="true" />
              {t(saving ? "saving" : "log_save")}
            </Button>
          </div>
        </div>
      </form>
    </>
  );
}

function reasonOf(t: RecipesMessages, stop: Stop, name: (id: FoodId) => string, locale: string): string {
  switch (stop.kind) {
    case "what":
    case "nobody":
      return t(`log_stop_${stop.kind}`);
    case "choose":
      return t("log_stop_choose", { name: stop.name.toLocaleLowerCase(locale) });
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

/** Under "How much was made": to weigh a recipe's batch, or what the foods of a meal without one add up to. */
function madeHint(t: RecipesMessages, locale: string, named: boolean, typed: boolean, total: number): string {
  if (!named) {
    return t("cooked_made_hint");
  }
  if (total === 0) {
    return t("log_made_empty");
  }
  return t(typed ? "log_made_sum" : "log_made_filled", { amount: amountText(total, "g", locale) });
}
