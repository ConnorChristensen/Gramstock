"use client";
// The nutrition card of a template's page (E12): one bowl at the page's multiplier, as a range over the foods each
// part could take. Nothing at all for a person with nutrition off (A4).
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import type { EnergyUnit } from "@gramstock/nutrition-contract/records";
import { formatNutrient } from "@gramstock/shared/format-nutrient";
import { RecipeTemplateId } from "@gramstock/shared/ids";
import { useNutritionApi } from "./api.tsx";
import { FigureRows, FiguresCard, FiguresFailed, lackingIn, type OpenFood } from "./figures-card.tsx";
import { useFoodNames } from "./food-names.ts";
import { nutritionMessages, type Locale } from "./messages.ts";
import { useSettings } from "./settings-field.tsx";

interface Props {
  readonly locale: Locale;
  readonly templateId: string;
  /** How many times one person's bowl the page shows. */
  readonly times: number;
  readonly onOpenFood: OpenFood;
}

export function TemplateNutritionCard(props: Props) {
  const id = RecipeTemplateId.safeParse(props.templateId);
  const settings = useSettings();
  if (!id.success || settings.data?.tracking !== true) {
    return null;
  }
  return <Card {...props} id={id.data} unit={settings.data.energy_unit} />;
}

function Card(props: Props & { id: RecipeTemplateId; unit: EnergyUnit }) {
  const t = useMemo(() => nutritionMessages(props.locale), [props.locale]);
  const api = useNutritionApi();
  const nutrition = useQuery({
    ...api.nutrition.getTemplateNutrition.queryOptions({ input: { template_id: props.id, times: props.times } }),
    placeholderData: keepPreviousData,
    retry: false,
  });
  const { data } = nutrition;
  const nameOf = useFoodNames(props.locale, data === undefined ? [] : [...lackingIn(data.values), ...data.missing_values.map((share) => share.food_id), ...data.ranges.map((range) => range.food_id)]);
  if (nutrition.isError || data === undefined) {
    // A multiplier too large is said by the box it was typed in.
    return nutrition.isError && props.times === 1 ? <FiguresFailed t={t} locale={props.locale} retry={() => { void nutrition.refetch(); }} /> : null;
  }
  const per = t("template_per", { times: new Intl.NumberFormat(props.locale, { maximumFractionDigits: 3 }).format(data.times) });
  const covers = data.ranges.length === 0 ? "" : ` ${t(data.ranges.every((range) => range.in_stock) ? "template_range_stock" : "template_range_all")}`;
  const energy = (value: number | { min: number; max: number }) => formatNutrient(value, props.unit, props.locale);
  return (
    <FiguresCard t={t} locale={props.locale} subtitle={`${per}${covers}`} values={data.values}>
      <FigureRows
        t={t}
        locale={props.locale}
        unit={props.unit}
        values={data.values}
        nameOf={nameOf}
        onOpenFood={props.onOpenFood}
        missingValues={data.missing_values}
        uncovered={data.accuracy.to_taste.length === 0 ? [] : [t("uncovered_to_taste")]}
        ranges={data.ranges.map((range) => {
          const name = range.name ?? nameOf(range.food_id);
          const unit = range.per === "mixed" ? t("unit_either") : range.per;
          const line =
            range.energy.status !== "known"
              ? t("range_no_energy", { name })
              : t(range.in_stock ? "range_stock" : "range_all", { name, energy: energy(range.energy.range), unit, count: range.products });
          return {
            key: range.part_id,
            text: (
              <>
                {line}
                {range.adds.energy_kcal < 0.5 ? null : <span className="block text-muted-foreground">{t("range_adds_template", { energy: energy(range.adds.energy_kcal) })}</span>}
              </>
            ),
          };
        })}
      />
    </FiguresCard>
  );
}
