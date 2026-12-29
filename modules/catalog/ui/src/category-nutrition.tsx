"use client";
// What a category's form says about its nutrition (B5, B5a): the range per 100 g or ml over the foods inside it, which
// products it comes from and what was left out. Only to a person with nutrition on (A4), and only where nutrition is
// installed. It shows the saved state of the category: a save reads it again.
import { skipToken, useQuery } from "@tanstack/react-query";
import type { LeftOut, NutritionBasis } from "@gramstock/nutrition-contract/inputs";
import type { NutrientValue } from "@gramstock/nutrition-contract/values";
import type { EnergyUnit } from "@gramstock/nutrition-contract/records";
import type { FoodViewWire } from "@gramstock/catalog-contract/wire";
import type { Measure } from "@gramstock/shared/amounts/shared";
import { formatNutrient } from "@gramstock/shared/format-nutrient";
import type { FoodId } from "@gramstock/shared/ids";
import { NutrientCode } from "@gramstock/shared/nutrient-code";
import { Alert, AlertDescription } from "@gramstock/ui/components/alert";
import { Button } from "@gramstock/ui/components/button";
import { useCatalogApi } from "./api.tsx";
import type { CatalogMessages, Locale } from "./messages.ts";
import { useFoodName } from "./product-name.ts";

type CategoryBasis = Extract<NutritionBasis, { kind: "category" }>;

/** The order of the rows: four shown, four folded. */
const MAIN: readonly NutrientCode[] = ["energy_kcal", "protein", "fat", "carbohydrate"];
const MORE: readonly NutrientCode[] = ["fibre", "sugars", "saturated_fat", "salt"];

const NOT_ASKED = ["nutrition", "not asked"];

/** Whether some nutrient's range is of the products inside, and not the category's own default (B5b). */
function fromProducts(basis: CategoryBasis): boolean {
  return Object.values(basis.sources).some((source) => source === "in_stock" || source === "all");
}

/** The line under the title: which products the range covers. */
function basisLine(t: CatalogMessages, basis: CategoryBasis): string {
  const sources = Object.values(basis.sources);
  if (basis.listed === 0) {
    return t("category_nutrition_empty");
  }
  if (!fromProducts(basis)) {
    return t("category_nutrition_none");
  }
  if (basis.all_on_its_defaults) {
    return t("category_nutrition_all_defaults", { count: basis.listed });
  }
  const stocked = sources.includes("in_stock");
  // B5b: how many of the products the line is about have no values of their own.
  const covered = basis.used.filter((product) => !stocked || product.in_stock);
  const count = covered.filter((product) => basis.on_defaults.includes(product.food_id)).length;
  const part = count === 0 ? "" : count === covered.length ? t("category_nutrition_part_all") : t("category_nutrition_part_some", { count });
  if (basis.in_stock === null) {
    return t("category_nutrition_listed", { count: basis.listed, part });
  }
  if (stocked) {
    return t("category_nutrition_stock", { count: basis.in_stock, part });
  }
  return t(basis.in_stock === 0 ? "category_nutrition_no_stock" : "category_nutrition_stock_without", { count: basis.listed, part });
}

export function CategoryNutrition(props: { t: CatalogMessages; locale: Locale; foodId: FoodId; measure: Measure; foods: readonly FoodViewWire[] | undefined }) {
  const { t, locale, foodId } = props;
  const api = useCatalogApi().nutrition;
  const nameOf = useFoodName(locale);
  const settings = useQuery({ queryKey: api?.getSettings.queryKey() ?? NOT_ASKED, queryFn: api === null ? skipToken : () => api.getSettings.call() });
  const shown = api !== null && settings.data?.tracking === true;
  const nutrition = useQuery({
    queryKey: api?.getFoodNutrition.queryKey({ input: { food_id: foodId } }) ?? NOT_ASKED,
    queryFn: api === null ? skipToken : () => api.getFoodNutrition.call({ food_id: foodId }),
    enabled: shown,
  });
  if (settings.data?.tracking !== true || (nutrition.data === undefined && !nutrition.isError)) {
    return null;
  }
  const title = t("category_nutrition_title", { unit: props.measure });
  if (nutrition.data === undefined) {
    return (
      <section aria-label={title} className="flex flex-col items-start gap-2 rounded-lg bg-muted/60 p-3">
        <Alert variant="destructive">
          <AlertDescription>{t("nutrition_load_failed")}</AlertDescription>
        </Alert>
        <Button type="button" variant="outline" className="h-11 px-4" onClick={() => { void nutrition.refetch(); }}>{t("retry")}</Button>
      </section>
    );
  }
  const { basis, values } = nutrition.data;
  if (basis.kind !== "category") {
    return null;
  }
  const unit: EnergyUnit = settings.data.energy_unit;
  const figure = (value: NutrientValue, code: NutrientCode) =>
    value.status === "unknown" ? t("nutrition_unknown") : formatNutrient(value.range, code === "energy_kcal" ? unit : code === "salt" ? "salt" : "g", locale);
  const name = (id: FoodId) => {
    const view = props.foods?.find((each) => each.food.id === id);
    return view === undefined ? "…" : nameOf(view);
  };
  const leftOut = (left: LeftOut) => {
    if (left.codes.length === NutrientCode.options.length) {
      return t("category_left_out_all", { name: name(left.food_id) });
    }
    if (left.codes.length === NutrientCode.options.length - 1 && !left.codes.includes("energy_kcal")) {
      return t("category_left_out_but_energy", { name: name(left.food_id) });
    }
    const nutrients = new Intl.ListFormat(locale).format([...MAIN, ...MORE].filter((code) => left.codes.includes(code)).map((code) => t(`nutrient_${code}`).toLocaleLowerCase(locale)));
    return t("category_left_out_some", { name: name(left.food_id), nutrients });
  };
  const line = basisLine(t, basis);
  // With every product on the defaults, the rows would only repeat the boxes above.
  const any = fromProducts(basis) && !basis.all_on_its_defaults;
  // B5a is per nutrient: where the line above says "in stock", a row that had to look further says so.
  const elsewhere = Object.values(basis.sources).includes("in_stock");
  const rows = (codes: readonly NutrientCode[]) => (
    <dl className="flex flex-col">
      {codes.map((code) => (
        <div key={code} className="flex flex-wrap justify-between gap-x-3 border-b py-2 last:border-b-0">
          <dt>{t(`nutrient_${code}`)}</dt>
          <dd className="font-medium tabular-nums">{figure(values[code], code)}</dd>
          {elsewhere && basis.sources[code] === "all" ? <dd className="w-full text-muted-foreground">{t("category_nutrition_row_all")}</dd> : null}
          {basis.sources[code] === "default" ? <dd className="w-full text-muted-foreground">{t("category_nutrition_row_default")}</dd> : null}
        </div>
      ))}
    </dl>
  );
  const omitted =
    basis.left_out.length === 0 ? null : (
      <>
        <p className="pt-2 font-medium">{t("category_left_out_title")}</p>
        <ul className="flex flex-col">
          {basis.left_out.map((left) => (
            <li key={left.food_id} className="py-1 break-words text-muted-foreground">{leftOut(left)}</li>
          ))}
        </ul>
      </>
    );
  return (
    <section aria-label={title} className="flex flex-col gap-2 rounded-lg bg-muted/60 p-3 text-sm">
      <div className="flex flex-col gap-1">
        <h2 className="font-medium">{title}</h2>
        <p className="text-muted-foreground">{line}</p>
      </div>
      {basis.assumed_density.length === 0 ? null : (
        <div className="text-muted-foreground">
          <p>{t("category_density_guessed")}</p>
          <ul className="flex flex-col">
            {basis.assumed_density.map((id) => (
              <li key={id}><a href={`/foods/${id}`} className="break-words underline">{name(id)}</a></li>
            ))}
          </ul>
        </div>
      )}
      {any ? (
        <>
          {rows(MAIN)}
          <details className="border-t">
            <summary className="min-h-11 cursor-pointer content-center font-medium">{t("category_nutrition_more")}</summary>
            {rows(MORE)}
          </details>
          <details className="border-t">
            <summary className="min-h-11 cursor-pointer content-center font-medium">{t("category_nutrition_used")}</summary>
            <ul className="flex flex-col">
              {basis.used.map((product) => (
                <li key={product.food_id} className="flex justify-between gap-3 py-1">
                  <span className="min-w-0 break-words">{name(product.food_id)}</span>
                  <span className="shrink-0 tabular-nums">{figure(product.energy, "energy_kcal")}</span>
                </li>
              ))}
            </ul>
            {omitted}
          </details>
        </>
      ) : null}
    </section>
  );
}
