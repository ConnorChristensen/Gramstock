"use client";
// F8, F15: "Log a meal". One page says what was made, what it took out of stock, who ate it and what is left, and
// puts it on the plan. Nothing changes until "Save meal". The cook's ID, the leftovers' package ID and a new meal's
// are kept while the page is open, so sending it twice cooks once (ERD rule 6.8).
import { useMemo, useState } from "react";
import { RecipeId, RecipeTemplateId } from "@gramstock/shared/ids";
import { amountFromZero } from "./cook-model.ts";
import { NameBox } from "./log-name.tsx";
import { LogHeader, PAGE, type LogMealProps, type Source } from "./log-parts.tsx";
import { LogForRecipe, LogForTemplate, LogNamed } from "./log-recipe.tsx";
import { recipesMessages, type RecipesMessages } from "./messages.ts";

/** The recipe or template the address names, if it names one. */
function asked(props: LogMealProps): Source | null {
  const recipe = RecipeId.safeParse(props.recipeId);
  if (recipe.success) {
    return { kind: "recipe", id: recipe.data };
  }
  const template = RecipeTemplateId.safeParse(props.templateId);
  return template.success ? { kind: "template", id: template.data } : null;
}

export function LogMeal(props: LogMealProps) {
  const t = useMemo(() => recipesMessages(props.locale), [props.locale]);
  const first = asked(props);
  const [chosen, setChosen] = useState<Source | null>(first);
  // What the address says goes with the recipe it names.
  const asGiven = first !== null && chosen?.id === first.id;
  const make = !asGiven || props.make === null ? null : amountFromZero(props.make);
  const common = { ...props, t, entryId: asGiven ? props.entryId : null, choose: setChosen, clear: () => { setChosen(null); } };
  if (chosen === null) {
    // A meal that only has a name is found again only on the plan (F15).
    return props.plan === null ? <Choosing t={t} locale={props.locale} choose={setChosen} /> : <LogNamed {...common} />;
  }
  return chosen.kind === "recipe" ? <LogForRecipe key={chosen.id} {...common} id={chosen.id} target={make === 0 ? null : make} /> : <LogForTemplate key={chosen.id} {...common} id={chosen.id} />;
}

/** Before a recipe or template is chosen there is nothing to say about foods, so only the question is asked. */
function Choosing(props: { t: RecipesMessages; locale: string; choose: (source: Source) => void }) {
  const { t } = props;
  const [name, setName] = useState("");
  return (
    <section className={PAGE}>
      <LogHeader t={t} back={null} />
      <div className="max-w-md">
        <NameBox t={t} locale={props.locale} named={false} name={name} onChange={setName} choose={props.choose} />
      </div>
      <p role="status" className="text-sm text-muted-foreground">{t("log_cant", { reason: t("log_stop_what") })}</p>
    </section>
  );
}
