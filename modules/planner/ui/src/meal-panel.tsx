"use client";
// A planned meal (F1, F2, F4, F9): who eats it and how much, what stock can't cover, and taking it off the plan.
// What it is doesn't change: it is removed and added again. A past or cooked meal is only shown, until a past one is
// corrected (F10a): who ate and how much is then typed, and stock stays as it is.
import { skipToken, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type { PersonRecord } from "@gramstock/identity-contract/records";
import type { PreviewPortionsInput } from "@gramstock/planner-contract/inputs";
import type { SlotRecord } from "@gramstock/planner-contract/records";
import type { MealWire, UsualPortionWire } from "@gramstock/planner-contract/wire";
import type { LocalDate } from "@gramstock/shared/dates";
import type { PersonId } from "@gramstock/shared/ids";
import { Button } from "@gramstock/ui/components/button";
import { DialogFooter, DialogHeader, DialogTitle } from "@gramstock/ui/components/dialog";
import { usePlannerApi } from "./api.tsx";
import { Failure } from "./card.tsx";
import { errorMessage } from "./errors.ts";
import { useNames } from "./food-name.ts";
import { amountText, longDay } from "./format.ts";
import { MealActions } from "./meal-actions.tsx";
import { MakeAbout, makeOf } from "./make-about.tsx";
import type { PlannerMessages } from "./messages.ts";
import { Panel } from "./panel.tsx";
import { usePortionPreview, WhyNot } from "./portion-preview.tsx";
import { Portions, portionsToSend, previewRows, settled as settledRows, typedTotal, type PortionRows } from "./portions.tsx";

export function MealPanel(props: {
  t: PlannerMessages;
  locale: string;
  meal: MealWire;
  slots: readonly SlotRecord[];
  today: LocalDate;
  /** F2a: who skips the meal's slot, and who eats another meal there. */
  skippers: readonly PersonId[];
  elsewhere: readonly PersonId[];
  close: () => void;
}) {
  const { t } = props;
  const api = usePlannerApi();
  const names = useNames(props.locale);
  const people = useQuery(api.identity.listPeople.queryOptions({ input: {} }));
  const usual = useQuery(api.planner.listUsualPortions.queryOptions());
  if (people.data === undefined || usual.data === undefined) {
    return (
      <Panel closeLabel={t("close")} close={props.close}>
        <DialogHeader>
          <DialogTitle>{names.meal(props.meal.label)}</DialogTitle>
        </DialogHeader>
        {people.isError || usual.isError ? <Failure>{t("load_failed")}</Failure> : <p role="status">{t("loading")}</p>}
      </Panel>
    );
  }
  return <Form {...props} people={people.data} usual={usual.data} />;
}

function Form(props: Parameters<typeof MealPanel>[0] & { people: readonly PersonRecord[]; usual: readonly UsualPortionWire[] }) {
  const { t, locale, today } = props;
  const api = usePlannerApi();
  const queryClient = useQueryClient();
  const names = useNames(locale);
  // The meal as it was opened, which a save is checked against.
  const [meal] = useState(props.meal);
  const [rows, setRows] = useState<PortionRows>(
    () =>
      new Map(
        props.people.map((person) => {
          const portion = meal.portions.find((row) => row.person_id === person.id);
          const own = props.usual.find((row) => row.person_id === person.id)?.grams ?? null;
          // Someone ticked now starts as a new meal does.
          return [person.id, portion === undefined ? { ticked: false, typed: null, start: own, usual: own, origin: "auto" as const, saved: false } : { ticked: true, typed: null, start: portion.grams, usual: own, origin: portion.origin, saved: true }];
        }),
      ),
  );
  // Who skips as the meal was opened, and as it is being set.
  const [skipped] = useState<ReadonlySet<PersonId>>(() => new Set(props.skippers));
  const [skipping, setSkipping] = useState(skipped);
  const [typedMake, setTypedMake] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const measure = meal.label.measure;
  const name = names.meal(meal.label);
  const [correcting, setCorrecting] = useState(false);
  const [removing, setRemoving] = useState(false);
  const planning = meal.date >= today && !meal.done;
  const editable = planning || correcting;
  /** Every amount as the plan has it, to type over: nothing is worked out for a day gone by. */
  const correct = () => {
    setRows(
      new Map(
        props.people.map((person) => {
          const portion = meal.portions.find((row) => row.person_id === person.id);
          return [person.id, { ticked: portion !== undefined, typed: null, start: portion?.grams ?? null, usual: null, origin: "manual" as const, saved: portion !== undefined }];
        }),
      ),
    );
    setCorrecting(true);
  };

  const what: PreviewPortionsInput["what"] | null =
    meal.kind === "food"
      ? meal.food_id === null ? null : { kind: "food", food_id: meal.food_id }
      : meal.kind === "cook"
        ? meal.recipe_id === null ? null : { kind: "cook", recipe_id: meal.recipe_id }
        : meal.dish_id === null ? null : { kind: "from_batch", batch_dish_id: meal.dish_id };
  const asked = previewRows(rows);
  const preview = usePortionPreview(!planning || what === null || asked.length === 0 ? null : { date: meal.date, slot_id: meal.slot_id, entry_id: meal.id, what, portions: asked });
  const shown = settledRows(rows, preview.people);

  // What later meals eat from this one's batch.
  const later = meal.later_g ?? 0;
  const own = typedTotal(shown, locale);
  const recipe = useQuery(api.recipes.getRecipe.queryOptions({ input: planning && meal.kind === "cook" && meal.recipe_id !== null && !meal.label.deleted ? { id: meal.recipe_id } : skipToken }));
  // Without a finished weight there is no multiplier to show, and what was kept beyond the meals stays as it was.
  const finished = recipe.data?.finished.weight_g ?? null;
  // A batch sized to automatic portions isn't an amount anyone chose, so it follows what is typed over them too.
  const automatic = meal.portions.some((row) => row.origin === "auto") || preview.people?.some((person) => person.grams !== null) === true;
  const make = finished === null ? null : makeOf(t, locale, { finished, saved: meal.batch_g, own, later, typed: typedMake, grows: automatic });
  const listed = portionsToSend(shown, locale);
  // Someone who has left the household isn't listed, and what they ate stays.
  const others = correcting ? meal.portions.filter((row) => !props.people.some((person) => person.id === row.person_id)).map(({ person_id, grams, origin }) => ({ person_id, grams, origin })) : [];
  // Nobody may have eaten a meal that was cooked or eaten; one that wasn't needs someone, or comes off the plan.
  const sent = "portions" in listed ? { portions: [...listed.portions, ...others] } : "nobody" in listed && correcting && (others.length > 0 || meal.done) ? { portions: others } : listed;
  // Cooking and eating act on the plan as saved. An automatic portion is as saved whatever it comes to.
  const planned = new Map(meal.portions.map((row) => [row.person_id, row]));
  const changed =
    !("portions" in sent) ||
    sent.portions.length !== planned.size ||
    sent.portions.some((row) => {
      const before = planned.get(row.person_id);
      return before === undefined || before.origin !== row.origin || (row.origin !== "auto" && before.grams !== row.grams);
    });
  // A ticked person eats here, which ends their skip by itself.
  const ticked = (person: PersonId) => rows.get(person)?.ticked === true;
  const toSkip = [...skipping].filter((person) => !skipped.has(person) && !ticked(person));
  const toUndo = [...skipped].filter((person) => !skipping.has(person) && !ticked(person));
  const unsaved = editable && (typedMake !== null || changed || toSkip.length > 0 || toUndo.length > 0);
  // With neither the multiplier nor the portions touched, what was kept stays as it was; a batch that leftovers had
  // made grow shrinks again when they are removed.
  const untouched = make === null || (typedMake === null && !changed);
  const extraToSave = () => (untouched ? (meal.extra_g ?? 0) : (make.extra ?? 0));
  // A meal needs someone eating it: when those left unticked skip instead, saving takes it off the plan.
  const instead = editable && "nobody" in sent && toSkip.length > 0;
  const without = "without" in sent ? props.people.find((person) => person.id === sent.without) : undefined;
  const problem = !tried ? null : "nobody" in sent ? t("error_who") : without === undefined ? null : t("error_amount", { name: without.display_name });

  const settled = {
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: api.planner.key() });
      props.close();
    },
    onError: async (error: unknown) => {
      setFailure(errorMessage(t, error));
      await queryClient.invalidateQueries({ queryKey: api.planner.key() });
    },
  };
  // The meal first: a skip is refused for someone who still has a portion here. Each step can be sent again.
  const save = useMutation({
    mutationFn: async (input: Parameters<typeof api.planner.updateEntry.call>[0]) => {
      await api.planner.updateEntry.call(input);
      const slot = { date: meal.date, slot_id: meal.slot_id };
      if (toSkip.length > 0) {
        await api.planner.skipMeal.call({ ...slot, people: toSkip });
      }
      if (toUndo.length > 0) {
        await api.planner.undoSkip.call({ ...slot, people: toUndo });
      }
    },
    ...settled,
  });
  const remove = useMutation(api.planner.removeEntry.mutationOptions(settled));
  const removePast = useMutation(api.planner.removePastEntry.mutationOptions(settled));
  // F10a: the same order as for a meal to come.
  const saveCorrection = useMutation({
    mutationFn: async (input: Parameters<typeof api.planner.correctEntry.call>[0]) => {
      await api.planner.correctEntry.call(input);
      const slot = { date: meal.date, slot_id: meal.slot_id };
      if (toSkip.length > 0) {
        await api.planner.skipMeal.call({ ...slot, people: toSkip });
      }
      if (toUndo.length > 0) {
        await api.planner.undoSkip.call({ ...slot, people: toUndo });
      }
    },
    ...settled,
  });
  // Removed first, for the same reason.
  const skipInstead = useMutation({
    mutationFn: async (people: PersonId[]) => {
      await (correcting ? api.planner.removePastEntry : api.planner.removeEntry).call({ id: meal.id });
      await api.planner.skipMeal.call({ date: meal.date, slot_id: meal.slot_id, people });
    },
    ...settled,
  });
  const busy = save.isPending || remove.isPending || skipInstead.isPending || saveCorrection.isPending || removePast.isPending;
  const kindName = meal.kind === "cook" ? t("kind_cook") : meal.kind === "from_batch" ? t("kind_from_batch") : t("kind_food");

  return (
    <Panel closeLabel={t("close")} close={props.close}>
      <form
        className="flex flex-col gap-4"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          setTried(true);
          setFailure(null);
          if (instead) {
            skipInstead.mutate(toSkip);
            return;
          }
          if (!editable || !("portions" in sent) || (make !== null && make.extra === null)) {
            return;
          }
          if (correcting) {
            saveCorrection.mutate({ id: meal.id, portions: sent.portions.map(({ person_id, grams }) => ({ person_id, grams })), expected_updated_at: meal.updated_at });
            return;
          }
          save.mutate({ id: meal.id, portions: sent.portions, extra_g: meal.kind === "cook" ? extraToSave() : 0, expected_updated_at: meal.updated_at });
        }}
      >
        <DialogHeader>
          <DialogTitle className="leading-snug break-words">{t("meal_title", { name, day: longDay(meal.date, locale) })}</DialogTitle>
          <p className="text-sm text-muted-foreground">
            {kindName}
            {meal.label.deleted ? ` · ${t("deleted")}` : ""}
          </p>
          {meal.recipe_id === null || meal.label.deleted ? null : (
            <a href={`/recipes/${meal.recipe_id}`} className="w-fit py-1 text-sm underline">{t("open_recipe")}</a>
          )}
        </DialogHeader>
        {meal.unconverted ? <p className="text-sm text-muted-foreground">{t("unconverted_meal")}</p> : null}
        {meal.missing === null || meal.missing.length === 0 ? null : (
          <div className="flex flex-col gap-1">
            <h3 className="text-sm font-medium">{t("missing_title")}</h3>
            <ul className="list-inside list-disc text-sm">
              {meal.missing.map((food) => (
                <li key={food.food_id}><bdi>{food.name}</bdi></li>
              ))}
            </ul>
          </div>
        )}
        {editable ? (
          <>
            {make !== null ? <MakeAbout t={t} locale={locale} make={make} later={later} change={setTypedMake} /> : null}
            <Portions
              t={t}
              locale={locale}
              people={props.people}
              rows={rows}
              shown={shown}
              preview={preview.people}
              measure={measure}
              past={correcting}
              change={setRows}
              skipping={{
                chosen: skipping,
                blocked: new Set(props.elsewhere),
                change: (person, skips) => {
                  const next = new Set(skipping);
                  if (skips) {
                    next.add(person);
                  } else {
                    next.delete(person);
                  }
                  setSkipping(next);
                },
              }}
              why={(person, unbalanced) => <WhyNot t={t} locale={locale} name={person.display_name} slots={props.slots} unbalanced={unbalanced} />}
            />
            {preview.error === null ? null : <Failure>{errorMessage(t, preview.error)}</Failure>}
          </>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">{meal.done ? t("meal_done") : t("past_day")}</p>
            <ul className="flex flex-col gap-1">
              {meal.portions.map((portion) => (
                <li key={portion.person_id} className="flex justify-between gap-3">
                  <bdi>{props.people.find((person) => person.id === portion.person_id)?.display_name ?? "…"}</bdi>
                  <span>{amountText(portion.grams, measure, locale)}</span>
                </li>
              ))}
            </ul>
          </>
        )}
        {correcting ? null : <MealActions t={t} locale={locale} meal={meal} close={props.close} unsaved={unsaved} />}
        {meal.date < today && !correcting ? (
          <Button type="button" variant="outline" className="h-11 w-fit px-4" onClick={correct}>{t("correct_meal")}</Button>
        ) : null}
        {correcting ? <p className="text-sm font-medium">{t("stock_unchanged")}</p> : null}
        {instead ? <p className="text-sm">{t("skip_removes")}</p> : null}
        {problem === null || instead ? null : <Failure>{problem}</Failure>}
        {failure === null ? null : <Failure>{failure}</Failure>}
        {removing ? (
          <div role="group" aria-label={t("remove")} className="flex flex-col gap-2 rounded-xl border p-3 text-sm">
            <p>{t("remove_past_ask")}</p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="destructive" className="h-auto min-h-11 px-4 whitespace-normal" disabled={busy} onClick={() => { setFailure(null); removePast.mutate({ id: meal.id }); }}>{t("remove_past_yes", { name })}</Button>
              <Button type="button" variant="outline" className="h-11 px-4" onClick={() => { setRemoving(false); }}>{t("remove_past_no")}</Button>
            </div>
          </div>
        ) : null}
        {editable ? (
          <DialogFooter className="sm:flex-wrap sm:justify-between">
            <Button type="button" variant="ghost" className="h-11 px-4 text-destructive" disabled={busy} onClick={() => { setFailure(null); if (correcting) { setRemoving(true); } else { remove.mutate({ id: meal.id }); } }}>{t("remove")}</Button>
            <span className="flex flex-col-reverse gap-2 sm:flex-row">
              <Button type="button" variant="outline" className="h-11 px-4" onClick={props.close}>{t("cancel")}</Button>
              <Button type="submit" className="h-11 px-4" disabled={busy || recipe.isLoading || preview.waiting}>{instead ? t("remove_and_skip") : t("save")}</Button>
            </span>
          </DialogFooter>
        ) : null}
      </form>
    </Panel>
  );
}
