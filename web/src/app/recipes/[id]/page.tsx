import { requestLocale } from "../../../locale.ts";
import { Recipe } from "../recipe.tsx";

// The recipe is read in the browser, so the page itself has nothing to fetch.
export const dynamic = "force-dynamic";

export default async function Page(props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  return <Recipe locale={await requestLocale()} recipeId={id} />;
}
