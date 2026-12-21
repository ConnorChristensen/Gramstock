// The catalog's heading with a count of foods. Takes the locale as a prop, so it has no global state
// and a native app could reuse the messages.
import { gram } from "@gramstock/shared/amounts/gram";
import { toNumber } from "@gramstock/shared/amounts/shared";
import { catalogMessages } from "./messages.ts";

export function FoodHeading(props: { locale: "en" | "nl"; count: number; sample: number }) {
  const t = catalogMessages(props.locale);
  const amount = new Intl.NumberFormat(props.locale, { style: "unit", unit: "gram" }).format(toNumber(gram.of(props.sample)));
  return (
    <section>
      <h1>{t("food_heading")}</h1>
      <p>{t("food_count", { count: props.count })}</p>
      <p>{amount}</p>
    </section>
  );
}
