"use client";
// Where food details come from, at the foot of the personal settings: what Open Food Facts' licence asks to be said, and that
// nutrition can come from USDA, which is public domain.
import { useMemo } from "react";
import { catalogMessages, type Locale } from "./messages.ts";

const SOURCE = "{source}";
const LICENCE = "{licence}";

export function FoodData(props: { locale: Locale }) {
  const t = useMemo(() => catalogMessages(props.locale), [props.locale]);
  // The sentence's order is the language's own, so it is cut where the two links go.
  const parts = t("food_data_text", { source: SOURCE, licence: LICENCE }).split(/(\{source\}|\{licence\})/u);
  return (
    <section className="flex flex-col gap-1 border-t pt-4 text-sm">
      <h2 className="font-semibold">{t("food_data_title")}</h2>
      <p className="text-muted-foreground">
        {parts.map((part, index) =>
          part === SOURCE ? (
            <a key={index} href="https://world.openfoodfacts.org" className="underline">{"Open Food Facts"}</a>
          ) : part === LICENCE ? (
            <a key={index} href="https://opendatacommons.org/licenses/odbl/1-0/" className="underline">{t("food_data_licence")}</a>
          ) : (
            part
          ),
        )}
      </p>
      <p className="text-muted-foreground">{t("food_data_usda")}</p>
    </section>
  );
}
