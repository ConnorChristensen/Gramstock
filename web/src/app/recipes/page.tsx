import { RecipeList } from "@gramstock/recipes-ui/recipe-list";
import { requestLocale } from "../../locale.ts";

// The list is read in the browser, so the page itself has nothing to fetch.
export const dynamic = "force-dynamic";

export default async function Page() {
  return <RecipeList locale={await requestLocale()} />;
}
