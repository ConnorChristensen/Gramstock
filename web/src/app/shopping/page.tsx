import { ShoppingView } from "@gramstock/shopping-ui/shopping-view";
import { requestLocale } from "../../locale.ts";

// The list is read in the browser, so the page itself has nothing to fetch.
export const dynamic = "force-dynamic";

export default async function Page() {
  return <ShoppingView locale={await requestLocale()} />;
}
