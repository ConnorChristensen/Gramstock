// What a recipe's and a template's nutrition cards share: a pie chart of the macros, four nutrients shown and four folded, a figure with a
// value missing naming the food behind it and what each such food could add (E6), and the fold that says where a range comes from (E1a).
import { ChevronRight } from "lucide-react";
import { useId, type ReactNode } from "react";
import type { MissingShare } from "@gramstock/nutrition-contract/inputs";
import { certainRange, type NutrientValue, type NutrientValues } from "@gramstock/nutrition-contract/values";
import type { EnergyUnit } from "@gramstock/nutrition-contract/records";
import { formatNutrient } from "@gramstock/shared/format-nutrient";
import type { FoodId } from "@gramstock/shared/ids";
import type { NutrientCode } from "@gramstock/shared/nutrient-code";
import { Alert, AlertDescription } from "@gramstock/ui/components/alert";
import { Button } from "@gramstock/ui/components/button";
import { MacroPie, macroShares, sliceColour, type MacroShares } from "./macro-chart.tsx";
import type { NutritionMessages } from "./messages.ts";

const MAIN: readonly NutrientCode[] = ["energy_kcal", "protein", "fat", "carbohydrate"];
const MORE: readonly NutrientCode[] = ["fibre", "sugars", "saturated_fat", "salt"];
const CARD = "flex flex-col overflow-hidden rounded-xl border text-sm";

/** Opens a food beside the page; the button gets the focus back when it closes. */
export type OpenFood = (id: FoodId, button: HTMLButtonElement) => void;

const displayOf = (code: NutrientCode, unit: EnergyUnit) => (code === "energy_kcal" ? unit : code === "salt" ? "salt" : "g");

export function figureText(t: NutritionMessages, locale: string, unit: EnergyUnit, value: NutrientValue, code: NutrientCode): string {
  if (value.status === "unknown") {
    return t("value_unknown");
  }
  return formatNutrient(value.status === "known" ? value.range : certainRange(value.range, value.could_add), displayOf(code, unit), locale);
}

/** The foods that lack a value, over all the nutrients, to have their names read. */
export function lackingIn(values: NutrientValues): FoodId[] {
  return [...MAIN, ...MORE].flatMap((code) => {
    const value = values[code];
    return value.status === "known" ? [] : value.missing;
  });
}

/** With `values`, the card has their chart beside its title, or says why it has none. */
export function FiguresCard(props: { t: NutritionMessages; locale: string; subtitle?: string; values?: NutrientValues; children?: ReactNode }) {
  const { t } = props;
  const id = useId();
  const shares = props.values === undefined ? null : macroShares(props.values);
  return (
    <section aria-labelledby={id} className={CARD}>
      <div className="flex items-start justify-between gap-3 p-4 pb-2">
        <div className="flex min-w-0 flex-col gap-1">
          <h2 id={id} className="text-base font-medium">{t("nutrition_card")}</h2>
          {props.subtitle === undefined ? null : <p className="text-muted-foreground">{props.subtitle}</p>}
          {shares === null ? null : <p className="text-muted-foreground">{"slices" in shares ? t("chart_note") : t("chart_unknown", { macro: shares.unknown })}</p>}
        </div>
        {shares !== null && "slices" in shares ? <MacroPie t={t} locale={props.locale} slices={shares.slices} /> : null}
      </div>
      {props.children}
    </section>
  );
}

export function FiguresFailed(props: { t: NutritionMessages; locale: string; retry: () => void }) {
  return (
    <FiguresCard t={props.t} locale={props.locale}>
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
  /** What each food without a value could add, in the basis of `values`, the most first. */
  readonly missingValues: readonly MissingShare[];
}

/** The name is a button, so the sentence is cut where the name goes: `text` is the sentence with `NAME` for it. */
const NAME = "\u0001";

function Named(props: RowsProps & { food: FoodId; text: string }) {
  const [before, after] = props.text.split(NAME);
  return (
    <>
      {before}
      <button type="button" className="text-start underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50" onClick={(event) => { props.onOpenFood(props.food, event.currentTarget); }}>
        <bdi>{props.nameOf(props.food)}</bdi>
      </button>
      {after}
    </>
  );
}

/** "Chili spice mix has no value", naming the one that could add the most of this nutrient. */
function Lacking(props: RowsProps & { missing: readonly FoodId[]; code: NutrientCode }) {
  const { t } = props;
  const most = (food: FoodId) => props.missingValues.find((each) => each.food_id === food)?.could_add[props.code] ?? 0;
  const [first, ...rest] = props.missing.toSorted((a, b) => most(b) - most(a));
  if (first === undefined) {
    return null;
  }
  return (
    <span className="block text-muted-foreground break-words">
      <Named {...props} food={first} text={rest.length === 0 ? t("missing_one", { name: NAME }) : t("missing_more", { name: NAME, count: rest.length })} />
    </span>
  );
}

/** "Chili spice mix could add up to 45 kcal and 2 g fibre." */
function CouldAdd(props: RowsProps & { share: MissingShare }) {
  const { t, locale, unit, share } = props;
  const amounts = [...MAIN, ...MORE].flatMap((code) => {
    // Nothing that would be shown as 0.
    const amount = share.could_add[code];
    if (amount < (code === "energy_kcal" ? 0.5 : code === "salt" ? 0.005 : 0.05)) {
      return [];
    }
    const value = formatNutrient(amount, displayOf(code, unit), locale);
    return [code === "energy_kcal" ? value : t("amount_of", { value, nutrient: t(`nutrient_${code}`).toLocaleLowerCase(locale) })];
  });
  if (amounts.length === 0) {
    return null;
  }
  return (
    <li className="py-1 break-words">
      <Named {...props} food={share.food_id} text={t("could_add", { name: NAME, amounts: new Intl.ListFormat(locale).format(amounts) })} />
    </li>
  );
}

function Rows(props: RowsProps & { codes: readonly NutrientCode[]; shares?: MacroShares | null }) {
  const { t, locale, unit, values } = props;
  return (
    <dl className="flex flex-col">
      {props.codes.map((code) => {
        const value = values[code];
        const colour = sliceColour(props.shares ?? null, code);
        return (
          <div key={code} className="flex justify-between gap-3 border-b py-2 last:border-b-0">
            <dt className="min-w-0">
              {colour === undefined ? null : <span aria-hidden="true" className="me-1.5 inline-block size-2 rounded-full" style={{ backgroundColor: colour }} />}
              {t(`nutrient_${code}`)}
              {value.status === "known" ? null : <Lacking {...props} missing={value.missing} code={code} />}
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

/** `uncovered`: what the most that could be added leaves out, as sentences (E6). */
export function FigureRows(props: RowsProps & { ranges: readonly { readonly key: string; readonly text: ReactNode }[]; uncovered?: readonly string[] }) {
  const { t } = props;
  return (
    <>
      <div className="px-4">
        <Rows {...props} codes={MAIN} shares={macroShares(props.values)} />
      </div>
      <Fold title={t("more_fold")}>
        <Rows {...props} codes={MORE} />
      </Fold>
      {props.missingValues.length === 0 ? null : (
        <Fold title={t("missing_fold")}>
          <ul className="flex flex-col pb-2">
            {props.missingValues.map((share) => (
              <CouldAdd key={share.food_id} {...props} share={share} />
            ))}
            {(props.uncovered ?? []).map((sentence) => (
              <li key={sentence} className="py-1 break-words text-muted-foreground">{sentence}</li>
            ))}
          </ul>
        </Fold>
      )}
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
