// What a recipe's and a template's nutrition cards share: four nutrients shown and four folded, a figure that isn't
// known naming the food behind it (E6), and the fold that says where a range comes from (E1a).
import { ChevronRight } from "lucide-react";
import { useId, type ReactNode } from "react";
import type { NutrientValue, NutrientValues } from "@gramstock/nutrition-contract/values";
import type { EnergyUnit } from "@gramstock/nutrition-contract/records";
import { formatNutrient } from "@gramstock/shared/format-nutrient";
import type { FoodId } from "@gramstock/shared/ids";
import type { NutrientCode } from "@gramstock/shared/nutrient-code";
import { Alert, AlertDescription } from "@gramstock/ui/components/alert";
import { Button } from "@gramstock/ui/components/button";
import type { NutritionMessages } from "./messages.ts";

const MAIN: readonly NutrientCode[] = ["energy_kcal", "protein", "fat", "carbohydrate"];
const MORE: readonly NutrientCode[] = ["fibre", "sugars", "saturated_fat", "salt"];
const CARD = "flex flex-col overflow-hidden rounded-xl border text-sm";

/** Opens a food beside the page; the button gets the focus back when it closes. */
export type OpenFood = (id: FoodId, button: HTMLButtonElement) => void;

export function figureText(t: NutritionMessages, locale: string, unit: EnergyUnit, value: NutrientValue, code: NutrientCode): string {
  return value.status === "known" ? formatNutrient(value.range, code === "energy_kcal" ? unit : code === "salt" ? "salt" : "g", locale) : t("value_unknown");
}

/** The foods that lack a value, over all the nutrients, to have their names read. */
export function lackingIn(values: NutrientValues): FoodId[] {
  return [...MAIN, ...MORE].flatMap((code) => {
    const value = values[code];
    return value.status === "known" ? [] : value.missing;
  });
}

export function FiguresCard(props: { t: NutritionMessages; subtitle?: string; children?: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={CARD}>
      <div className="flex flex-col gap-1 p-4 pb-2">
        <h2 id={id} className="text-base font-medium">{props.t("nutrition_card")}</h2>
        {props.subtitle === undefined ? null : <p className="text-muted-foreground">{props.subtitle}</p>}
      </div>
      {props.children}
    </section>
  );
}

export function FiguresFailed(props: { t: NutritionMessages; retry: () => void }) {
  return (
    <FiguresCard t={props.t}>
      <div className="flex flex-col items-start gap-2 px-4 pb-4">
        <Alert variant="destructive">
          <AlertDescription>{props.t("load_failed")}</AlertDescription>
        </Alert>
        <Button type="button" variant="outline" className="h-11 px-4" onClick={props.retry}>{props.t("retry")}</Button>
      </div>
    </FiguresCard>
  );
}

interface RowsProps {
  readonly t: NutritionMessages;
  readonly locale: string;
  readonly unit: EnergyUnit;
  readonly values: NutrientValues;
  readonly nameOf: (id: FoodId) => string;
  readonly onOpenFood: OpenFood;
}

/** "Chili spice mix has no value", the name opening the food. */
function Lacking(props: RowsProps & { missing: readonly FoodId[] }) {
  const { t, missing } = props;
  const [first] = missing;
  if (first === undefined) {
    return null;
  }
  // The name is a button, so the sentence is cut where the name goes.
  const mark = "\u0001";
  const [before, after] = (missing.length === 1 ? t("missing_one", { name: mark }) : t("missing_more", { name: mark, count: missing.length - 1 })).split(mark);
  return (
    <span className="block text-muted-foreground break-words">
      {before}
      <button type="button" className="text-start underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50" onClick={(event) => { props.onOpenFood(first, event.currentTarget); }}>
        <bdi>{props.nameOf(first)}</bdi>
      </button>
      {after}
    </span>
  );
}

function Rows(props: RowsProps & { codes: readonly NutrientCode[] }) {
  const { t, locale, unit, values } = props;
  return (
    <dl className="flex flex-col">
      {props.codes.map((code) => {
        const value = values[code];
        return (
          <div key={code} className="flex justify-between gap-3 border-b py-2 last:border-b-0">
            <dt className="min-w-0">
              {t(`nutrient_${code}`)}
              {value.status === "known" ? null : <Lacking {...props} missing={value.missing} />}
            </dt>
            <dd className="shrink-0 font-medium tabular-nums">{figureText(t, locale, unit, value, code)}</dd>
          </div>
        );
      })}
    </dl>
  );
}

function Fold(props: { title: string; children: ReactNode }) {
  return (
    <details className="group border-t px-4">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50 [&::-webkit-details-marker]:hidden">
        <ChevronRight className="size-4 shrink-0 text-muted-foreground group-open:rotate-90 rtl:-scale-x-100 rtl:group-open:-rotate-90" aria-hidden="true" />
        {props.title}
      </summary>
      {props.children}
    </details>
  );
}

export function FigureRows(props: RowsProps & { ranges: readonly { readonly key: string; readonly text: ReactNode }[] }) {
  const { t } = props;
  return (
    <>
      <div className="px-4">
        <Rows {...props} codes={MAIN} />
      </div>
      <Fold title={t("more_fold")}>
        <Rows {...props} codes={MORE} />
      </Fold>
      {props.ranges.length === 0 ? null : (
        <Fold title={t("ranges_fold")}>
          <ul className="flex flex-col pb-2">
            {props.ranges.map((range) => (
              <li key={range.key} className="py-1 break-words">{range.text}</li>
            ))}
          </ul>
        </Fold>
      )}
    </>
  );
}
