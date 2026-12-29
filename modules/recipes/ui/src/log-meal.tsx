"use client";
// F8, F15: "Log a meal". One page says what was made, what it took out of stock, who ate it and what is left, and
// puts it on the plan. Nothing changes until "Save meal". The cook's ID, the leftovers' package ID and a new meal's
// are kept while the page is open, so sending it twice cooks once (ERD rule 6.8).
import { useQuery } from "@tanstack/react-query";
import { useId, useMemo, useState } from "react";
import { RecipeId } from "@gramstock/shared/ids";
import { useRecipesApi } from "./api.tsx";
import { amountFromZero } from "./cook-model.ts";
import { FoodPicker, type FoodChoice } from "./food-picker.tsx";
import { Field, LogHeader, PAGE, type LogMealProps } from "./log-parts.tsx";
import { LogForRecipe, LogNamed } from "./log-recipe.tsx";
import { recipesMessages, type RecipesMessages } from "./messages.ts";

export function LogMeal(props: LogMealProps) {
  const t = useMemo(() => recipesMessages(props.locale), [props.locale]);
  const first = RecipeId.safeParse(props.recipeId);
  const [chosen, setChosen] = useState<RecipeId | null>(first.success ? first.data : null);
  // What the address says goes with the recipe it names.
  const asGiven = first.success && chosen === first.data;
  const make = !asGiven || props.make === null ? null : amountFromZero(props.make);
  const common = { ...props, t, entryId: asGiven ? props.entryId : null, choose: setChosen, clear: () => { setChosen(null); } };
  if (chosen === null) {
    // A meal that isn't a recipe is found again only on the plan (F15).
    return props.plan === null ? <Choosing t={t} choose={setChosen} /> : <LogNamed {...common} />;
  }
  return <LogForRecipe key={chosen} {...common} id={chosen} target={make === 0 ? null : make} />;
}

/** Before a recipe is chosen there is nothing to say about foods, so only the question is asked. */
function Choosing(props: { t: RecipesMessages; choose: (id: RecipeId) => void }) {
  const { t } = props;
  const api = useRecipesApi();
  const id = useId();
  const recipes = useQuery(api.recipes.listRecipes.queryOptions());
  // A pasted recipe that isn't converted, or one in a loop, can't be cooked.
  const usable = (recipes.data ?? []).filter((summary) => !summary.recipe.unconverted && summary.loop === null);
  const choices: FoodChoice[] = usable.map((summary) => ({ food: { kind: "existing", id: summary.recipe.output_food_id }, kind: "recipe", label: summary.recipe.name, name: summary.recipe.name }));
  return (
    <section className={PAGE}>
      <LogHeader t={t} back={null} />
      <div className="max-w-md">
        <Field label={t("log_what")} htmlFor={id} hint={t("log_what_hint_recipe")}>
          <FoodPicker
            t={t}
            chosen=""
            isNew={false}
            autoFocus={false}
            invalid={false}
            choices={choices}
            loading={recipes.isPending}
            failed={recipes.isError}
            label={t("log_what")}
            placeholder={t("log_what_placeholder_recipe")}
            none={t("log_what_none")}
            onChoose={(food) => {
              const found = usable.find((summary) => summary.recipe.output_food_id === food?.id);
              if (found !== undefined) {
                props.choose(found.recipe.id);
              }
            }}
          />
        </Field>
      </div>
      <p role="status" className="text-sm text-muted-foreground">{t("log_cant", { reason: t("log_stop_what") })}</p>
    </section>
  );
}
