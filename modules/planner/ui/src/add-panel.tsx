"use client";
// Adding a meal (F1, F2, F5): a recipe to cook, leftovers of a batch planned earlier, or a food eaten as it is.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import type { PersonRecord } from "@gramstock/identity-contract/records";
import type { SlotRecord } from "@gramstock/planner-contract/records";
import type { UsualPortionWire } from "@gramstock/planner-contract/wire";
import { LocalDate } from "@gramstock/shared/dates";
import { FoodId, newId, PlanDishId, PlanEntryId, RecipeId, type MealSlotId } from "@gramstock/shared/ids";
import { Button } from "@gramstock/ui/components/button";
import { DialogFooter, DialogHeader, DialogTitle } from "@gramstock/ui/components/dialog";
import { Input } from "@gramstock/ui/components/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@gramstock/ui/components/tabs";
import { usePlannerApi } from "./api.tsx";
import { Failure } from "./card.tsx";
import { errorMessage } from "./errors.ts";
import { useNames } from "./food-name.ts";
import { longDay, REQUIRED } from "./format.ts";
import { MakeAbout, makeOf } from "./make-about.tsx";
import type { PlannerMessages } from "./messages.ts";
import { Panel } from "./panel.tsx";
import { Portions, portionsToSend, typedTotal, type PortionRows } from "./portions.tsx";

/** As many choices as are listed at once; typing narrows them. */
const SHOWN = 8;

type Kind = "recipe" | "leftovers" | "food";

export interface Adding {
  /** The day and slot of the cell it was opened from; null when it was opened for a recipe, to be chosen here. */
  readonly date: LocalDate;
  readonly slot: MealSlotId;
  readonly choose: boolean;
  readonly recipe: RecipeId | null;
}

export function AddPanel(props: { t: PlannerMessages; locale: string; adding: Adding; today: LocalDate; slots: readonly SlotRecord[]; close: () => void; added: (date: LocalDate) => void }) {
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

interface Choice {
  readonly value: string;
  readonly label: string;
}

function Choices(props: { name: string; legend: string; choices: readonly Choice[]; empty: string; chosen: string | null; choose: (value: string) => void }) {
  return (
    <fieldset className="flex flex-col">
      <legend className="sr-only">{props.legend}</legend>
      {props.choices.length === 0 ? <p className="text-sm text-muted-foreground">{props.empty}</p> : null}
      {props.choices.map((choice) => (
        <label key={choice.value} className="flex min-h-11 items-center gap-3">
          <input type="radio" name={props.name} className="size-5 accent-primary" checked={props.chosen === choice.value} onChange={() => { props.choose(choice.value); }} />
          <bdi className="min-w-0 flex-1 break-words">{choice.label}</bdi>
        </label>
      ))}
    </fieldset>
  );
}

/** The choices a search leaves, the chosen one always among them. */
function matching(choices: readonly Choice[], search: string, chosen: string | null, locale: string): Choice[] {
  const wanted = search.trim().toLocaleLowerCase(locale);
  const found = choices.filter((choice) => choice.label.toLocaleLowerCase(locale).includes(wanted)).slice(0, SHOWN);
  const kept = choices.find((choice) => choice.value === chosen);
  return kept === undefined || found.includes(kept) ? found : [kept, ...found];
}

function Form(props: Parameters<typeof AddPanel>[0] & { people: readonly PersonRecord[]; usual: readonly UsualPortionWire[] }) {
  const { t, locale, adding } = props;
  const api = usePlannerApi();
  const queryClient = useQueryClient();
  const names = useNames(locale);
  const id = useId();
  // One ID for the panel: saving again is the same meal.
  const [entry] = useState(() => newId(PlanEntryId));
  const [date, setDate] = useState<string>(adding.date);
  const [slot, setSlot] = useState<MealSlotId>(adding.slot);
  const [kind, setKind] = useState<Kind>("recipe");
  const [search, setSearch] = useState("");
  const [recipe, setRecipe] = useState<string | null>(adding.recipe);
  const [batch, setBatch] = useState<string | null>(null);
  const [food, setFood] = useState<string | null>(null);
  const [typedMake, setTypedMake] = useState<string | null>(null);
  const [rows, setRows] = useState<PortionRows>(
    () => new Map(props.people.map((person) => [person.id, { ticked: true, typed: null, start: props.usual.find((row) => row.person_id === person.id)?.grams ?? null, origin: "default" as const }])),
  );
  const [tried, setTried] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const day = LocalDate.safeParse(date);
  const validDay = day.success && day.data >= props.today ? day.data : null;
  const recipes = useQuery({ ...api.recipes.listRecipes.queryOptions(), enabled: kind === "recipe" });
  const foods = useQuery({ ...api.catalog.listFoods.queryOptions(), enabled: kind === "food" });
  const batches = useQuery({ ...api.planner.listBatches.queryOptions({ input: { date: validDay ?? adding.date, slot_id: slot } }), enabled: kind === "leftovers" && validDay !== null });

  const recipeChoices = (recipes.data ?? []).map((summary) => ({ value: summary.recipe.id, label: summary.recipe.name }));
  const foodChoices = (foods.data ?? []).map((view) => ({ value: view.food.id, label: names.food(view) }));
  const batchChoices = (batches.data ?? []).map((option) => ({ value: option.dish_id, label: t("batch_option", { name: names.meal(option.label), day: longDay(option.date, locale) }) }));
  const chosen = kind === "recipe" ? recipeChoices.find((row) => row.value === recipe) : kind === "food" ? foodChoices.find((row) => row.value === food) : batchChoices.find((row) => row.value === batch);
  const measure = kind === "food" ? (foods.data?.find((view) => view.food.id === food)?.food.measure ?? "g") : "g";

  const needed = typedTotal(rows, locale);
  const make = makeOf(t, locale, { needed, extra: 0, typed: typedMake });
  const sent = portionsToSend(rows, locale);
  const without = "without" in sent ? props.people.find((person) => person.id === sent.without) : undefined;
  const problem = !tried
    ? null
    : chosen === undefined
      ? t("error_what")
      : "nobody" in sent
        ? t("error_who")
        : without === undefined
          ? null
          : t("error_amount", { name: without.display_name });

  const add = useMutation(
    api.planner.addEntry.mutationOptions({
      onSuccess: async () => {
        await queryClient.invalidateQueries({ queryKey: api.planner.key() });
        props.added(validDay ?? adding.date);
      },
      onError: async (error) => {
        setFailure(errorMessage(t, error));
        await queryClient.invalidateQueries({ queryKey: api.planner.key() });
      },
    }),
  );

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
          if (chosen === undefined || validDay === null || !("portions" in sent) || (kind === "recipe" && make.extra === null)) {
            return;
          }
          const what =
            kind === "recipe"
              ? { kind: "cook" as const, recipe_id: RecipeId.parse(recipe), extra_g: make.extra ?? 0 }
              : kind === "food"
                ? { kind: "food" as const, food_id: FoodId.parse(food) }
                : { kind: "from_batch" as const, batch_dish_id: PlanDishId.parse(batch) };
          add.mutate({ id: entry, date: validDay, slot_id: slot, what, portions: sent.portions });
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
        <Tabs value={kind} onValueChange={(value) => { setKind(value === "leftovers" ? "leftovers" : value === "food" ? "food" : "recipe"); setSearch(""); setTried(false); }}>
          <span className="text-sm font-medium">{t("what_label")}{REQUIRED}</span>
          <TabsList className="group-data-horizontal/tabs:h-11 w-full">
            <TabsTrigger value="recipe">{t("recipe")}</TabsTrigger>
            <TabsTrigger value="leftovers">{t("leftovers")}</TabsTrigger>
            <TabsTrigger value="food">{t("food")}</TabsTrigger>
          </TabsList>
          <TabsContent value="recipe" className="flex flex-col gap-1.5">
            <Input type="search" className="max-md:h-11" aria-label={t("search_recipe")} placeholder={t("search_recipe")} value={search} onChange={(event) => { setSearch(event.target.value); }} />
            {recipes.isError ? <Failure>{t("load_failed")}</Failure> : recipes.data === undefined ? <p role="status">{t("loading")}</p> : <Choices name={`${id}-recipe`} legend={t("recipe")} choices={matching(recipeChoices, search, recipe, locale)} empty={t("no_recipes")} chosen={recipe} choose={setRecipe} />}
            <p className="text-sm text-muted-foreground">{t("recipe_hint")}</p>
          </TabsContent>
          <TabsContent value="leftovers" className="flex flex-col gap-1.5">
            {batches.isError ? <Failure>{t("load_failed")}</Failure> : batches.data === undefined ? <p role="status">{t("loading")}</p> : <Choices name={`${id}-batch`} legend={t("leftovers")} choices={batchChoices} empty={t("no_batches")} chosen={batch} choose={setBatch} />}
            <p className="text-sm text-muted-foreground">{t("leftovers_hint")}</p>
          </TabsContent>
          <TabsContent value="food" className="flex flex-col gap-1.5">
            <Input type="search" className="max-md:h-11" aria-label={t("search_food")} placeholder={t("search_food")} value={search} onChange={(event) => { setSearch(event.target.value); }} />
            {foods.isError ? <Failure>{t("load_failed")}</Failure> : foods.data === undefined ? <p role="status">{t("loading")}</p> : <Choices name={`${id}-food`} legend={t("food")} choices={matching(foodChoices, search, food, locale)} empty={t("no_foods")} chosen={food} choose={setFood} />}
            <p className="text-sm text-muted-foreground">{t("food_hint")}</p>
          </TabsContent>
        </Tabs>
        {kind === "recipe" ? <MakeAbout t={t} locale={locale} make={make} later={0} change={setTypedMake} /> : null}
        <Portions t={t} locale={locale} people={props.people} rows={rows} measure={measure} change={setRows} />
        {problem === null ? null : <Failure>{problem}</Failure>}
        {failure === null ? null : <Failure>{failure}</Failure>}
        <DialogFooter className="sm:flex-col-reverse">
          <Button type="button" variant="outline" className="h-11 px-4" onClick={props.close}>{t("cancel")}</Button>
          <Button type="submit" className="h-auto min-h-11 px-4 whitespace-normal" disabled={add.isPending || validDay === null}>
            {chosen === undefined ? t("add_action", { day: dayName }) : t("add_named", { name: chosen.label, day: dayName })}
          </Button>
        </DialogFooter>
      </form>
    </Panel>
  );
}
