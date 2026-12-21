// The catalog's heading with a count of foods. Takes the locale as a prop, so it has no global state
// and a native app could reuse the messages.
import { gram } from "@gramstock/shared/amounts/gram";
import { toNumber } from "@gramstock/shared/amounts/shared";
import { food_count, food_heading } from "./generated/paraglide/messages.js";

export function FoodHeading(props: { locale: "en" | "nl"; count: number; sample: number }) {
  const options = { locale: props.locale };
  const amount = new Intl.NumberFormat(props.locale, { style: "unit", unit: "gram" }).format(toNumber(gram.of(props.sample)));
  return (
    <section>
      <h1>{food_heading({}, options)}</h1>
      <p>{food_count({ count: props.count }, options)}</p>
      <p>{amount}</p>
    </section>
  );
}
