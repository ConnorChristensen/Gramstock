"use client";
// The nutrition card of a recipe's page (E1a, E4, E6): per 100 g of finished dish, or in all the batch being looked at makes.
// Nothing at all for a person with
// nutrition off (A4). The app never suggests making a recipe more specific (E1b).
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import type { RecipeNutrition, RecipeProblem } from "@gramstock/nutrition-contract/inputs";
import type { EnergyUnit } from "@gramstock/nutrition-contract/records";
import type { NutrientValue, NutrientValues } from "@gramstock/nutrition-contract/values";
import { formatNutrient } from "@gramstock/shared/format-nutrient";
import { RecipeId, type FoodId } from "@gramstock/shared/ids";
import { NutrientCode } from "@gramstock/shared/nutrient-code";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@gramstock/ui/components/tabs";
import { useNutritionApi } from "./api.tsx";
import { FigureRows, FiguresCard, FiguresFailed, lackingIn, type OpenFood } from "./figures-card.tsx";
import { useFoodNames } from "./food-names.ts";
import { nutritionMessages, type Locale, type NutritionMessages } from "./messages.ts";
import { useSettings } from "./settings-field.tsx";

interface Props {
  readonly locale: Locale;
  readonly recipeId: string;
  /** What the batch being looked at makes (E7); null while the page can't say, and then only per 100 g is shown. */
  readonly madeG: number | null;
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
  const [whole, setWhole] = useState(false);
  if (data === undefined) {
    return nutrition.isError ? <FiguresFailed t={t} locale={props.locale} retry={() => { void nutrition.refetch(); }} /> : null;
  }
  if (data.problem !== null) {
    return (
      <FiguresCard t={t} locale={props.locale}>
        <Problem t={t} locale={props.locale} problem={data.problem} nameOf={nameOf} />
      </FiguresCard>
    );
  }
  const ranges = data.ranges.filter((range) => Object.values(range.adds).some((add) => add > 0));
  // Null while per 100 g is what is shown.
  const inAll = whole ? props.madeG : null;
  const factor = inAll === null ? 1 : inAll / 100;
  const per =
    inAll === null
      ? t(data.accuracy.weight_estimated ? "recipe_per_estimated" : "recipe_per")
      : t(data.accuracy.weight_estimated ? "recipe_whole_estimated" : "recipe_whole", {
          weight: new Intl.NumberFormat(props.locale, { style: "unit", unit: "gram", maximumFractionDigits: 0 }).format(inAll),
        });
  const energy = (value: number | { min: number; max: number }) => formatNutrient(value, props.unit, props.locale);
  const rows = (
    <FigureRows
      t={t}
      locale={props.locale}
      unit={props.unit}
      values={scaled(data.values, factor)}
      nameOf={nameOf}
      onOpenFood={props.onOpenFood}
      missingValues={data.missing_values.map(({ food_id, could_add }) => {
        const inBatch = { ...could_add };
        for (const code of NutrientCode.options) {
          inBatch[code] = could_add[code] * factor;
        }
        return { food_id, could_add: inBatch };
      })}
      uncovered={[...(data.accuracy.to_taste.length === 0 ? [] : [t("uncovered_to_taste")]), ...(data.accuracy.weight_estimated ? [t("uncovered_weight")] : [])]}
      ranges={ranges.map((range) => {
        const name = nameOf(range.food_id);
        const line =
          range.energy.status !== "known"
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
              {range.adds.energy_kcal * factor < 0.5 ? null : (
                <span className="block text-muted-foreground">{t(inAll === null ? "range_adds_recipe" : "range_adds_recipe_whole", { energy: energy(range.adds.energy_kcal * factor) })}</span>
              )}
            </>
          ),
        };
      })}
    />
  );
  const subtitle = ranges.length === 0 ? per : `${per} ${t("recipe_range")}`;
  if (props.madeG === null) {
    return (
      <FiguresCard t={t} locale={props.locale} subtitle={subtitle} values={data.values}>
        {rows}
      </FiguresCard>
    );
  }
  return (
    <FiguresCard t={t} locale={props.locale} subtitle={subtitle} values={data.values}>
      <Tabs value={whole ? "whole" : "per_100"} onValueChange={(value) => { setWhole(value === "whole"); }} className="gap-0">
        <TabsList className="mx-4 w-auto self-stretch group-data-horizontal/tabs:h-9 max-md:group-data-horizontal/tabs:h-11">
          <TabsTrigger value="per_100">{t("tab_per_100")}</TabsTrigger>
          <TabsTrigger value="whole">{t("tab_whole")}</TabsTrigger>
        </TabsList>
        {/* One panel for both, so an opened fold stays open. */}
        <TabsContent value={whole ? "whole" : "per_100"}>{rows}</TabsContent>
      </Tabs>
    </FiguresCard>
  );
}

/** Figures per 100 g made into those of `factor` times as much. */
function scaled(values: NutrientValues, factor: number): NutrientValues {
  const each = (value: NutrientValue): NutrientValue => {
    if (value.status === "unknown") {
      return value;
    }
    const range = { min: value.range.min * factor, avg: value.range.avg * factor, max: value.range.max * factor };
    return value.status === "known" ? { status: "known", range } : { ...value, range, could_add: value.could_add * factor };
  };
  const result = { ...values };
  for (const code of NutrientCode.options) {
    result[code] = each(values[code]);
  }
  return result;
}

function foodsIn(data: RecipeNutrition): FoodId[] {
  const problem = data.problem;
  if (problem?.code === "loop") {
    return problem.food_ids;
  }
  if (problem?.code === "unconverted") {
    return problem.lines.flatMap((line) => line.food_id ?? []);
  }
  return [...lackingIn(data.values), ...data.missing_values.map((share) => share.food_id), ...data.ranges.map((range) => range.food_id)];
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
