"use client";
// The nutrition card of a recipe's page (E1a, E4, E6): per 100 g of finished dish. Nothing at all for a person with
// nutrition off (A4). The app never suggests making a recipe more specific (E1b).
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import type { RecipeNutrition, RecipeProblem } from "@gramstock/nutrition-contract/inputs";
import type { EnergyUnit } from "@gramstock/nutrition-contract/records";
import { formatNutrient } from "@gramstock/shared/format-nutrient";
import { RecipeId, type FoodId } from "@gramstock/shared/ids";
import { useNutritionApi } from "./api.tsx";
import { FigureRows, FiguresCard, FiguresFailed, lackingIn, type OpenFood } from "./figures-card.tsx";
import { useFoodNames } from "./food-names.ts";
import { nutritionMessages, type Locale, type NutritionMessages } from "./messages.ts";
import { useSettings } from "./settings-field.tsx";

interface Props {
  readonly locale: Locale;
  readonly recipeId: string;
  readonly onOpenFood: OpenFood;
}

export function RecipeNutritionCard(props: Props) {
  const id = RecipeId.safeParse(props.recipeId);
  const settings = useSettings();
  if (!id.success || settings.data?.tracking !== true) {
    return null;
  }
  return <Card {...props} id={id.data} unit={settings.data.energy_unit} />;
}

function Card(props: Props & { id: RecipeId; unit: EnergyUnit }) {
  const t = useMemo(() => nutritionMessages(props.locale), [props.locale]);
  const api = useNutritionApi();
  const nutrition = useQuery(api.nutrition.getRecipeNutrition.queryOptions({ input: { recipe_id: props.id } }));
  const { data } = nutrition;
  const nameOf = useFoodNames(props.locale, data === undefined ? [] : foodsIn(data));
  if (data === undefined) {
    return nutrition.isError ? <FiguresFailed t={t} retry={() => { void nutrition.refetch(); }} /> : null;
  }
  if (data.problem !== null) {
    return (
      <FiguresCard t={t}>
        <Problem t={t} locale={props.locale} problem={data.problem} nameOf={nameOf} />
      </FiguresCard>
    );
  }
  const ranges = data.ranges.filter((range) => Object.values(range.adds).some((add) => add > 0));
  const per = t(data.accuracy.weight_estimated ? "recipe_per_estimated" : "recipe_per");
  const energy = (value: number | { min: number; max: number }) => formatNutrient(value, props.unit, props.locale);
  return (
    <FiguresCard t={t} subtitle={ranges.length === 0 ? per : `${per} ${t("recipe_range")}`}>
      <FigureRows
        t={t}
        locale={props.locale}
        unit={props.unit}
        values={data.values}
        nameOf={nameOf}
        onOpenFood={props.onOpenFood}
        ranges={ranges.map((range) => {
          const name = nameOf(range.food_id);
          const line =
            range.energy.status === "unknown"
              ? t("range_no_energy", { name })
              : range.source === "default"
                ? t("range_default", { name, energy: energy(range.energy.range), unit: range.per })
                : t(range.source === "in_stock" ? "range_stock" : "range_all", { name, energy: energy(range.energy.range), unit: range.per, count: range.products });
          return {
            key: range.food_id,
            // Under half a kilocalorie would read as nothing.
            text: (
              <>
                {line}
                {range.adds.energy_kcal < 0.5 ? null : <span className="block text-muted-foreground">{t("range_adds_recipe", { energy: energy(range.adds.energy_kcal) })}</span>}
              </>
            ),
          };
        })}
      />
    </FiguresCard>
  );
}

function foodsIn(data: RecipeNutrition): FoodId[] {
  const problem = data.problem;
  if (problem?.code === "loop") {
    return problem.food_ids;
  }
  if (problem?.code === "unconverted") {
    return problem.lines.flatMap((line) => line.food_id ?? []);
  }
  return [...lackingIn(data.values), ...data.ranges.map((range) => range.food_id)];
}

/** E6: exactly which ingredient is missing what. */
function Problem(props: { t: NutritionMessages; locale: string; problem: RecipeProblem; nameOf: (id: FoodId) => string }) {
  const { t, problem } = props;
  if (problem.code === "loop") {
    const names = new Intl.ListFormat(props.locale).format(problem.food_ids.map(props.nameOf));
    return <p className="px-4 pb-4">{t("problem_loop", { names, count: problem.food_ids.length })}</p>;
  }
  if (problem.code === "no_ingredients") {
    return <p className="px-4 pb-4">{t("problem_no_ingredients")}</p>;
  }
  return (
    <div className="flex flex-col gap-1 px-4 pb-4">
      <p>{t("problem_unconverted")}</p>
      <ul className="text-muted-foreground">
        {problem.lines.map((line, index) => {
          const text = line.text ?? (line.food_id === null ? "" : props.nameOf(line.food_id));
          return (
            // The lines have no IDs here, and are never reordered within one answer.
            <li key={index} className="break-words" dir="auto">{t(line.food_id === null ? "line_no_food" : "line_no_amount", { text })}</li>
          );
        })}
      </ul>
    </div>
  );
}
