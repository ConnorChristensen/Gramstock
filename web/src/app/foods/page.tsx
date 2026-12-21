import { FoodBrowser } from "@gramstock/catalog-ui/food-browser";
import { requestLocale } from "../../locale.ts";

// The tree is read in the browser, level by level, so the page itself has nothing to fetch.
export const dynamic = "force-dynamic";

export default async function Page() {
  return <FoodBrowser locale={await requestLocale()} />;
}
