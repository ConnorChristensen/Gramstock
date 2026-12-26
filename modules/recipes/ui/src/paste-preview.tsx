"use client";
// The recipe a paste would become (E9a), drawn with the parts the recipe's pages are drawn with: an unconverted one
// as its lines, one that would be converted at once as the ingredients table. Nothing in it opens or navigates, so
// what is typed isn't left behind.
import { useQuery } from "@tanstack/react-query";
import type { FoodViewWire } from "@gramstock/catalog-contract/wire";
import type { PastedIngredient, PastedRead } from "@gramstock/recipes-contract/inputs";
import type { FoodId } from "@gramstock/shared/ids";
import { Badge } from "@gramstock/ui/components/badge";
import { useRecipesApi } from "./api.tsx";
import { byFood, sum } from "./combine.ts";
import { useFoodName } from "./foods.ts";
import { amountText } from "./format.ts";
import { ingredientNotes, togetherNotes } from "./ingredient-notes.ts";
import type { Locale, RecipesMessages } from "./messages.ts";
import { CARD, COLUMNS, IngredientTable, PastedLines, StepList } from "./recipe-cards.tsx";

export function PastePreview(props: { t: RecipesMessages; locale: Locale; name: string; read: PastedRead }) {
  const { t, locale, read } = props;
  const api = useRecipesApi();
  const nameOf = useFoodName(locale);
  const ids = [...new Set(read.lines.flatMap((line) => line.food_id ?? []))].sort((a, b) => a.localeCompare(b));
  const query = useQuery({ ...api.catalog.getFoods.queryOptions({ input: { ids } }), enabled: ids.length > 0, placeholderData: (previous) => previous });
  const foods = new Map<FoodId, FoodViewWire>((query.data ?? []).map((view) => [view.food.id, view]));
  // As the saved recipe would list them: by step, then as pasted.
  const lines = read.lines.map((line, index) => ({ line, id: String(index) })).sort((a, b) => a.line.step - b.line.step);
  const unconverted = read.lines.some((line) => line.food_id === null || line.amount === null);

  const nameFor = (line: PastedIngredient) => {
    const food = line.food_id === null ? undefined : foods.get(line.food_id);
    return line.food_id === null ? t("not_in_foods") : food === undefined ? "…" : nameOf(food);
  };
  const foodOf = (line: PastedIngredient) => (line.food_id === null ? undefined : foods.get(line.food_id));
  const about = (line: PastedIngredient, notes: readonly string[] = ingredientNotes(t, line, foodOf(line))) => (
    <>
      <span className="block font-medium break-words">{nameFor(line)}</span>
      {notes.map((note) => (
        <span key={note} className="block text-muted-foreground break-words">{note}</span>
      ))}
    </>
  );
  const amountFor = (line: PastedIngredient) => (line.amount === null || line.food_id === null ? "" : amountText(line.amount, foods.get(line.food_id)?.food.measure ?? "g", locale));

  // A converted recipe lists each food once, with what its lines come to.
  const together = byFood(lines.map(({ line, id }) => ({ ...line, id }))).map((rows) => {
    const [row] = rows;
    const totalOf = (some: readonly PastedIngredient[]) => amountFor({ ...row, amount: row.amount === null ? null : sum(some.map((each) => each.amount ?? 0)) });
    return { id: row.id, about: about(row, togetherNotes(t, rows, foodOf(row), () => totalOf(rows.filter((each) => each.optional)))), amount: totalOf(rows) };
  });

  const steps = read.steps.texts.map((text, index) => ({
    id: String(index),
    text,
    lines: lines
      .filter(({ line }) => line.step === index)
      .map(({ line, id }) =>
        unconverted ? (
          <li key={id} className="break-words" dir="auto">{line.text}</li>
        ) : (
          <li key={id} className="flex gap-3">
            <span className="w-20 shrink-0 text-end font-semibold">{amountFor(line)}</span>
            <span className="min-w-0 break-words">{nameFor(line)}</span>
          </li>
        ),
      ),
  }));

  return (
    <section aria-labelledby="paste-preview" className="flex flex-col gap-4 border-t pt-4">
      <h2 id="paste-preview" className="text-lg font-semibold">{t("preview")}</h2>
      <div className="flex flex-wrap items-center gap-2">
        {props.name === "" ? null : <h3 className="text-2xl font-semibold break-words" dir="auto">{props.name}</h3>}
        {unconverted ? <Badge variant="outline">{t("not_converted")}</Badge> : null}
      </div>
      <div className="@container">
        <div className={COLUMNS}>
          <div className={CARD}>
            <h2 className="p-4 pb-3 font-medium">{t("ingredients")}</h2>
            {unconverted ? (
              <PastedLines t={t} lines={lines.map(({ line, id }) => ({ id, text: line.text, about: about(line) }))} />
            ) : (
              <IngredientTable t={t} rows={together} />
            )}
          </div>
          <StepList t={t} steps={steps} />
        </div>
      </div>
    </section>
  );
}
