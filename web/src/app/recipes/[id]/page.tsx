import { RecipePage } from "@gramstock/recipes-ui/recipe-page";
import { requestLocale } from "../../../locale.ts";

// The recipe is read in the browser, so the page itself has nothing to fetch.
export const dynamic = "force-dynamic";

export default async function Page(props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  return <RecipePage locale={await requestLocale()} recipeId={id} />;
}
