import { CookMode } from "@gramstock/recipes-ui/cook-mode";
import { requestLocale } from "../../../../locale.ts";

export const dynamic = "force-dynamic";

export default async function Page(props: { params: Promise<{ id: string }>; searchParams: Promise<{ make?: string | string[] }> }) {
  const { id } = await props.params;
  const { make } = await props.searchParams;
  return <CookMode locale={await requestLocale()} recipeId={id} make={typeof make === "string" ? make : null} />;
}
