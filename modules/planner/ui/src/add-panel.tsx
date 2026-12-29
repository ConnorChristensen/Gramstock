"use client";
// Adding a meal (F1, F2, F5, F14): a recipe to cook, or a template filled from what is in the house, leftovers of a batch planned earlier, or a food eaten as it is.
// On a day gone by (F10a) it records what was eaten: nothing is worked out, no stock moves, and there are no templates,
// which are filled from what is in the house.
import { skipToken, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import type { PersonRecord } from "@gramstock/identity-contract/records";
import type { PreviewPortionsInput } from "@gramstock/planner-contract/inputs";
import type { SlotRecord } from "@gramstock/planner-contract/records";
import type { UsualPortionWire, WeekViewWire } from "@gramstock/planner-contract/wire";
import { LocalDate } from "@gramstock/shared/dates";
import { FoodId, newId, PersonId, PlanDishId, PlanEntryId, RecipeId, RecipeTemplateId, type MealSlotId } from "@gramstock/shared/ids";
import { SearchSelect, type Choice } from "@gramstock/ui/components/search-select";
import { Button } from "@gramstock/ui/components/button";
import { DialogFooter, DialogHeader, DialogTitle } from "@gramstock/ui/components/dialog";
import { Input } from "@gramstock/ui/components/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@gramstock/ui/components/tabs";
import { usePlannerApi } from "./api.tsx";
import { BowlFields } from "./bowl-fields.tsx";
import { partsToSend, placesOf, type Swaps } from "./bowl.ts";
import { Failure } from "./card.tsx";
import { errorMessage } from "./errors.ts";
import { useNames } from "./food-name.ts";
import { amountText, longDay, REQUIRED, sum, typedAmount } from "./format.ts";
import { MakeAbout, makeOf } from "./make-about.tsx";
import type { PlannerMessages } from "./messages.ts";
import { Panel } from "./panel.tsx";
import { usePortionPreview, WhyNot } from "./portion-preview.tsx";
import { SkipFields } from "./skip-fields.tsx";
import { Portions, portionsToSend, previewRows, settled as settledRows, textOf, typedTotal, type PortionRows } from "./portions.tsx";

type Kind = "recipe" | "leftovers" | "food" | "skip";

export interface Adding {
  /** The day and slot of the cell it was opened from; null when it was opened for a recipe or a template, to be chosen here. */
  readonly date: LocalDate;
  readonly slot: MealSlotId;
  readonly choose: boolean;
  /** A recipe or a template already chosen. */
  readonly recipe: RecipeId | RecipeTemplateId | null;
}

export function AddPanel(props: { t: PlannerMessages; locale: string; adding: Adding; today: LocalDate; meals: WeekViewWire["meals"]; skips: WeekViewWire["skips"]; slots: readonly SlotRecord[]; close: () => void; added: (date: LocalDate) => void }) {
  const { t } = props;
  const api = usePlannerApi();
  const people = useQuery(api.identity.listPeople.queryOptions({ input: {} }));
  const usual = useQuery(api.planner.listUsualPortions.queryOptions());
  if (people.data === undefined || usual.data === undefined) {
    return (
      <Panel closeLabel={t("close")} close={props.close}>
        <DialogHeader>
          <DialogTitle>{t("add_title")}</DialogTitle>
        </DialogHeader>
        {people.isError || usual.isError ? <Failure>{t("load_failed")}</Failure> : <p role="status">{t("loading")}</p>}
      </Panel>
    );
  }
  return <Form {...props} people={people.data} usual={usual.data} />;
}

function Batches(props: { name: string; legend: string; choices: readonly (Choice & { readonly left: string })[]; empty: string; chosen: string | null; choose: (value: string) => void }) {
  return (
    <fieldset className="flex flex-col">
      <legend className="sr-only">{props.legend}</legend>
      {props.choices.length === 0 ? <p className="text-sm text-muted-foreground">{props.empty}</p> : null}
      {props.choices.map((choice) => (
        <label key={choice.value} className="flex min-h-11 items-center gap-3">
          <input type="radio" name={props.name} className="size-5 accent-primary" aria-labelledby={`${props.name}-${choice.value}`} aria-describedby={`${props.name}-${choice.value}-left`} checked={props.chosen === choice.value} onChange={() => { props.choose(choice.value); }} />
          <bdi id={`${props.name}-${choice.value}`} className="min-w-0 flex-1 break-words">{choice.label}</bdi>
          <span id={`${props.name}-${choice.value}-left`} className="text-sm whitespace-nowrap text-muted-foreground">{choice.left}</span>
        </label>
      ))}
    </fieldset>
  );
}

function Form(props: Parameters<typeof AddPanel>[0] & { people: readonly PersonRecord[]; usual: readonly UsualPortionWire[] }) {
  const { t, locale, adding } = props;
  const api = usePlannerApi();
  const queryClient = useQueryClient();
  const names = useNames(locale);
  const id = useId();
  // Opened from a cell of a day gone by; a day chosen here is from today on.
  const past = !adding.choose && adding.date < props.today;
  // One ID for the panel: saving again is the same meal.
  const [entry] = useState(() => newId(PlanEntryId));
  // The same for the recipe and the dish a template makes.
  const [made] = useState(() => ({ recipe_id: newId(RecipeId), output_food_id: newId(FoodId) }));
  const [date, setDate] = useState<string>(adding.date);
  const [slot, setSlot] = useState<MealSlotId>(adding.slot);
  const [kind, setKind] = useState<Kind>("recipe");
  /** A recipe or a template: they are found in one list, and their IDs never collide. */
  const [recipe, setRecipe] = useState<string | null>(adding.recipe);
  const [swaps, setSwaps] = useState<Swaps>(new Map());
  const [batch, setBatch] = useState<string | null>(null);
  // F2a: who has a meal in this slot already, and who skips it. Skipping is offered from a slot's own "+" only.
  const eating = new Set(props.meals.filter((meal) => meal.date === date && meal.slot_id === slot).flatMap((meal) => meal.portions.map((portion) => portion.person_id)));
  const skipping = new Set(props.skips.filter((row) => row.date === date && row.slot_id === slot).map((row) => row.person_id));
  /** Who was unticked under "Who skips". */
  const [notSkipping, setNotSkipping] = useState<ReadonlySet<PersonId>>(new Set());
  const skippers = props.people.map((person) => person.id).filter((person) => !eating.has(person) && !skipping.has(person) && !notSkipping.has(person));
  const [food, setFood] = useState<string | null>(null);
  const [typedMake, setTypedMake] = useState<string | null>(null);
  const [rows, setRows] = useState<PortionRows>(
    () =>
      new Map(
        props.people.map((person) => {
          const usual = props.usual.find((row) => row.person_id === person.id)?.grams ?? null;
          // Everyone starts as automatic; who can't be gets their usual portion.
          const skips = props.skips.some((row) => row.date === adding.date && row.slot_id === adding.slot && row.person_id === person.id);
          return [person.id, { ticked: !skips, typed: null, start: usual, usual, origin: past ? ("default" as const) : ("auto" as const), saved: false }];
        }),
      ),
  );
  const [tried, setTried] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const day = LocalDate.safeParse(date);
  const validDay = day.success && (past || day.data >= props.today) ? day.data : null;
  const recipes = useQuery({ ...api.recipes.listRecipes.queryOptions(), enabled: kind === "recipe" });
  const templates = useQuery({ ...api.recipes.listTemplates.queryOptions(), enabled: kind === "recipe" && !past });
  const foods = useQuery({ ...api.catalog.listFoods.queryOptions(), enabled: kind === "food" });
  const batches = useQuery({ ...api.planner.listBatches.queryOptions({ input: { date: validDay ?? adding.date, slot_id: slot } }), enabled: kind === "leftovers" && validDay !== null });

  // Only a recipe with a finished weight, measured or estimated, can say what making it so many times yields (F4).
  // An unconverted one (E9a) has none and is planned all the same: its batch is what the portions come to.
  const plannable = (recipes.data ?? []).filter((summary) => summary.finished.weight_g !== null || summary.recipe.unconverted);
  const recipeChoices: Choice[] = [
    ...plannable.map((summary) => ({ value: summary.recipe.id, label: summary.recipe.name })),
    ...(templates.data ?? []).map((view) => ({ value: view.template.id, label: view.template.name, badge: t("template") })),
  ].toSorted((a, b) => a.label.localeCompare(b.label, locale));
  const unweighed = (recipes.data?.length ?? 0) - plannable.length;
  // The recipe the panel was opened for, if it is one that can't be planned yet.
  const refused = recipes.data?.find((summary) => summary.recipe.id === recipe && !plannable.includes(summary));
  const unconverted = kind === "recipe" && plannable.some((summary) => summary.recipe.id === recipe && summary.recipe.unconverted);
  const foodChoices: Choice[] = (foods.data ?? []).map((view) => ({ value: view.food.id, label: names.food(view), name: view.food.name }));
  const batchChoices = (batches.data ?? []).map((option) => ({ value: option.dish_id, label: t("batch_option", { name: names.meal(option.label), day: longDay(option.date, locale) }), left: t("batch_left", { amount: amountText(Math.round(option.left_g), "g", locale) }) }));
  const chosen = kind === "recipe" ? recipeChoices.find((row) => row.value === recipe) : kind === "food" ? foodChoices.find((row) => row.value === food) : kind === "leftovers" ? batchChoices.find((row) => row.value === batch) : undefined;
  const measure = kind === "food" ? (foods.data?.find((view) => view.food.id === food)?.food.measure ?? "g") : "g";

  const template = kind === "recipe" ? templates.data?.find((view) => view.template.id === recipe)?.template : undefined;
  const eaters = props.people.filter((person) => rows.get(person.id)?.ticked === true);
  // The bowl stays on screen while it is filled again for others.
  const suggestion = useQuery(
    api.planner.suggestBowl.queryOptions({
      input: template === undefined || validDay === null || eaters.length === 0 ? skipToken : { template_id: RecipeTemplateId.parse(template.id), date: validDay, slot_id: slot, people: eaters.map((person) => person.id) },
      placeholderData: (previous) => previous,
    }),
  );
  const filled = template !== undefined && suggestion.data?.template.id === template.id ? suggestion.data : undefined;
  const bowl = filled === undefined ? null : placesOf(filled, swaps);
  const bowlParts = partsToSend(bowl ?? []);
  const emptyBowl = bowl !== null && bowlParts.every((part) => part.food_ids.length === 0);

  // A bowl is one person's amounts together, a millilitre counting as a gram (F14).
  const oneBowl = bowl === null ? null : sum(bowl.flatMap(({ places }) => places.map((place) => place.choice?.each ?? 0)));
  const base: PortionRows = template === undefined ? rows : new Map([...rows].map(([person, row]) => [person, { ...row, start: oneBowl, usual: oneBowl }]));
  const what: PreviewPortionsInput["what"] | null =
    template !== undefined
      ? filled === undefined || suggestion.isPlaceholderData || emptyBowl
        ? null
        : { kind: "bowl", ...made, template_id: filled.template.id, template_updated_at: filled.template.updated_at, parts: bowlParts }
      : chosen === undefined
        ? null
        : kind === "recipe"
          ? { kind: "cook", recipe_id: RecipeId.parse(recipe) }
          : kind === "food"
            ? { kind: "food", food_id: FoodId.parse(food) }
            : { kind: "from_batch", batch_dish_id: PlanDishId.parse(batch) };
  const preview = usePortionPreview(past || what === null || validDay === null || eaters.length === 0 ? null : { date: validDay, slot_id: slot, entry_id: entry, what, portions: previewRows(base) });
  const shown = settledRows(base, preview.people);

  const finished = plannable.find((summary) => summary.recipe.id === recipe)?.finished.weight_g ?? null;
  const automatic = preview.people?.some((person) => person.grams !== null) === true;
  const make = finished === null ? null : makeOf(t, locale, { finished, saved: null, own: typedTotal(shown, locale), later: 0, typed: typedMake, grows: automatic });
  const sent = portionsToSend(shown, locale);
  const without = "without" in sent ? props.people.find((person) => person.id === sent.without) : undefined;
  const problem = !tried
    ? null
    : kind === "skip"
      ? skippers.length === 0 ? t("error_who") : null
      : chosen === undefined
      ? t("error_what")
      : eaters.length === 0
        ? t("error_who")
        : template !== undefined && emptyBowl
          ? t("error_bowl_empty")
          : without === undefined
            ? null
            : t("error_amount", { name: without.display_name });

  const settled = {
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: api.planner.key() });
      props.added(validDay ?? adding.date);
    },
    onError: async (error: unknown) => {
      setFailure(errorMessage(t, error));
      await queryClient.invalidateQueries({ queryKey: api.planner.key() });
    },
  };
  const add = useMutation(api.planner.addEntry.mutationOptions(settled));
  const addPast = useMutation(api.planner.addPastEntry.mutationOptions(settled));
  const addBowl = useMutation(api.planner.addBowl.mutationOptions(settled));
  const skip = useMutation(api.planner.skipMeal.mutationOptions(settled));
  // What is on screen has to be the bowl for these people on this day before it can be added.
  const filling = template !== undefined && eaters.length > 0 && (filled === undefined || suggestion.isPlaceholderData);

  const slotName = props.slots.find((row) => row.id === adding.slot)?.name ?? "";
  const dayName = validDay === null ? "" : longDay(validDay, locale);
  return (
    <Panel closeLabel={t("close")} close={props.close}>
      <form
        className="flex flex-col gap-4"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          setTried(true);
          setFailure(null);
          if (kind === "skip") {
            if (validDay !== null && skippers.length > 0) {
              skip.mutate({ date: validDay, slot_id: slot, people: skippers });
            }
            return;
          }
          if (template !== undefined) {
            if (filled !== undefined && validDay !== null && !emptyBowl && "portions" in sent) {
              // Everyone without a portion of their own gets the template's amounts.
              const portions = sent.portions.flatMap(({ person_id, grams, origin }) => (origin === "default" ? [] : [{ person_id, grams, origin }]));
              addBowl.mutate({ id: entry, ...made, template_id: filled.template.id, template_updated_at: filled.template.updated_at, date: validDay, slot_id: slot, people: eaters.map((person) => person.id), parts: bowlParts, portions });
            }
            return;
          }
          if (chosen === undefined || validDay === null || !("portions" in sent) || (kind === "recipe" && !past && !unconverted && (make?.extra ?? null) === null)) {
            return;
          }
          const what =
            kind === "recipe"
              ? { kind: "cook" as const, recipe_id: RecipeId.parse(recipe), extra_g: past ? 0 : (make?.extra ?? 0) }
              : kind === "food"
                ? { kind: "food" as const, food_id: FoodId.parse(food) }
                : { kind: "from_batch" as const, batch_dish_id: PlanDishId.parse(batch) };
          (past ? addPast : add).mutate({ id: entry, date: validDay, slot_id: slot, what, portions: sent.portions });
        }}
      >
        <DialogHeader>
          <DialogTitle>{adding.choose ? t("add_title") : t("add_title_on", { day: longDay(adding.date, locale), slot: slotName })}</DialogTitle>
          <p className="text-sm text-muted-foreground">{t("required")}</p>
        </DialogHeader>
        {adding.choose ? (
          <div className="flex flex-wrap gap-3">
            <div className="flex flex-col gap-1.5">
              <label htmlFor={`${id}-day`} className="text-sm font-medium">{t("day_label")}{REQUIRED}</label>
              <Input id={`${id}-day`} type="date" className="w-44 max-md:h-11" min={props.today} value={date} onChange={(event) => { setDate(event.target.value); setBatch(null); }} />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor={`${id}-slot`} className="text-sm font-medium">{t("slot_label")}{REQUIRED}</label>
              <select
                id={`${id}-slot`}
                className="h-8 rounded-lg border border-input bg-background px-2 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 max-md:h-11 md:text-sm"
                value={slot}
                onChange={(event) => { const next = props.slots.find((row) => row.id === event.target.value); if (next !== undefined) { setSlot(next.id); setBatch(null); } }}
              >
                {props.slots.map((row) => (
                  <option key={row.id} value={row.id}>{row.name}</option>
                ))}
              </select>
            </div>
          </div>
        ) : null}
        <Tabs value={kind} onValueChange={(value) => { setKind(value === "leftovers" ? "leftovers" : value === "food" ? "food" : value === "skip" ? "skip" : "recipe"); setTried(false); }}>
          <span className="text-sm font-medium">{t("what_label")}{REQUIRED}</span>
          <TabsList className="group-data-horizontal/tabs:h-11 w-full">
            <TabsTrigger value="recipe">{t("recipe")}</TabsTrigger>
            <TabsTrigger value="leftovers">{t("leftovers")}</TabsTrigger>
            <TabsTrigger value="food">{t("food")}</TabsTrigger>
            {adding.choose ? null : <TabsTrigger value="skip">{t("skip")}</TabsTrigger>}
          </TabsList>
          <TabsContent value="recipe" className="flex flex-col gap-1.5">
            {recipes.isError || templates.isError ? <Failure>{t("load_failed")}</Failure> : recipes.data === undefined || (templates.data === undefined && !past) ? <p role="status">{t("loading")}</p> : <SearchSelect label={t("recipe")} placeholder={t("search_recipe")} empty={t("no_recipes")} choices={recipeChoices} chosen={recipe} choose={(value) => { setRecipe(value); setTypedMake(null); setSwaps(new Map()); }} />}
            {unconverted ? <p className="text-sm text-muted-foreground">{t("unconverted_meal")}</p> : null}
            {refused === undefined ? null : <Failure>{t("no_weight", { name: refused.recipe.name })}</Failure>}
            <p className="text-sm text-muted-foreground">{t(template === undefined ? "recipe_hint" : "template_hint")}</p>
            {unweighed === 0 || template !== undefined ? null : <p className="text-sm text-muted-foreground">{t("unweighed_hidden")}</p>}
          </TabsContent>
          <TabsContent value="leftovers" className="flex flex-col gap-1.5">
            {batches.isError ? <Failure>{t("load_failed")}</Failure> : batches.data === undefined ? <p role="status">{t("loading")}</p> : <Batches name={`${id}-batch`} legend={t("leftovers")} choices={batchChoices} empty={t("no_batches")} chosen={batch} choose={setBatch} />}
            <p className="text-sm text-muted-foreground">{t("leftovers_hint")}</p>
          </TabsContent>
          <TabsContent value="food" className="flex flex-col gap-1.5">
            {foods.isError ? <Failure>{t("load_failed")}</Failure> : foods.data === undefined ? <p role="status">{t("loading")}</p> : <SearchSelect label={t("food")} placeholder={t("search_food")} empty={t("no_foods")} choices={foodChoices} chosen={food} choose={setFood} />}
            <p className="text-sm text-muted-foreground">{t("food_hint")}</p>
          </TabsContent>
          <TabsContent value="skip" className="flex flex-col gap-3">
            <p className="text-sm text-muted-foreground">{t("skip_hint")}</p>
            <SkipFields t={t} people={props.people} eating={eating} skipping={skipping} left={notSkipping} leave={setNotSkipping} />
          </TabsContent>
        </Tabs>
        {kind === "recipe" && !past && make !== null ? <MakeAbout t={t} locale={locale} make={make} later={0} change={setTypedMake} /> : null}
        {kind === "skip" ? null : (
          <Portions
            t={t}
            locale={locale}
            people={props.people}
            rows={base}
            shown={shown}
            preview={preview.people}
            measure={measure}
            past={past}
            change={setRows}
            why={(person, unbalanced) => <WhyNot t={t} locale={locale} name={person.display_name} slots={props.slots} unbalanced={unbalanced} />}
          />
        )}
        {preview.error === null ? null : <Failure>{errorMessage(t, preview.error)}</Failure>}
        {template === undefined || eaters.length === 0 || validDay === null ? null : suggestion.isError ? (
          <Failure>{errorMessage(t, suggestion.error)}</Failure>
        ) : bowl === null ? (
          <p role="status">{t("loading")}</p>
        ) : (
          <BowlFields t={t} locale={locale} bowl={bowl} eaters={eaters} grams={new Map(eaters.map((person) => { const row = shown.get(person.id); return [person.id, row === undefined ? null : typedAmount(textOf(row, locale))]; }))} swaps={swaps} change={setSwaps} />
        )}
        {problem === null ? null : <Failure>{problem}</Failure>}
        {failure === null ? null : <Failure>{failure}</Failure>}
        {past ? <p className="text-sm font-medium">{t("stock_unchanged")}</p> : null}
        <DialogFooter className="sm:flex-col-reverse">
          <Button type="button" variant="outline" className="h-11 px-4" onClick={props.close}>{t("cancel")}</Button>
          <Button type="submit" className="h-auto min-h-11 px-4 whitespace-normal" disabled={add.isPending || addPast.isPending || addBowl.isPending || skip.isPending || filling || preview.waiting || validDay === null}>
            {kind === "skip" ? t("skip_action", { slot: slotName, day: dayName }) : chosen === undefined ? t("add_action", { day: dayName }) : t("add_named", { name: chosen.label, day: dayName })}
          </Button>
        </DialogFooter>
      </form>
    </Panel>
  );
}
