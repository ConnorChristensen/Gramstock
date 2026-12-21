import { FoodCounter } from "@gramstock/catalog-ui/food-counter";
import { FoodHeading } from "@gramstock/catalog-ui/food-heading";
import { catalogClient } from "../api/catalog.ts";
import { Foods } from "./foods.tsx";

// Shows the household's data, so it is made for each request, never when the app is built.
export const dynamic = "force-dynamic";

export default async function Page(props: { searchParams: Promise<{ lang?: string }> }) {
  const { lang } = await props.searchParams;
  const { client } = catalogClient(() => process.env["GRAMSTOCK_HOST_URL"] ?? "http://127.0.0.1:3000");
  const foods = await client.browse({});
  const locale = lang === "nl" ? "nl" : "en";
  return (
    <>
      <FoodHeading locale={locale} count={foods.length} sample={1.5} />
      <FoodCounter locale={locale} />
      <Foods />
    </>
  );
}
