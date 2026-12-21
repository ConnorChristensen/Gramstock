import { FoodForm } from "@gramstock/catalog-ui/food-form";
import { requestLocale } from "../../../locale.ts";

// The form reads what it needs in the browser, so the page itself has nothing to fetch.
export const dynamic = "force-dynamic";

export default async function Page() {
  return <FoodForm locale={await requestLocale()} />;
}
