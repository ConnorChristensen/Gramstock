import { RecipeList } from "@gramstock/recipes-ui/recipe-list";
import { requestLocale } from "../../locale.ts";

// The list is read in the browser, so the page itself has nothing to fetch.
export const dynamic = "force-dynamic";

/** `?filter=cookable` opens the list on what can be cooked now, as Home's line does. */
export default async function Page(props: { searchParams: Promise<{ filter?: string | string[] }> }) {
  const { filter } = await props.searchParams;
  return <RecipeList locale={await requestLocale()} cookable={filter === "cookable"} />;
}
