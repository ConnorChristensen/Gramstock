import { CookMode } from "@gramstock/recipes-ui/cook-mode";
import { requestLocale } from "../../../../locale.ts";

export const dynamic = "force-dynamic";

/** `?meal=&date=`, the planned meal being cooked, is carried on to the confirmation. */
export default async function Page(props: { params: Promise<{ id: string }>; searchParams: Promise<{ make?: string | string[]; meal?: string | string[]; date?: string | string[] }> }) {
  const { id } = await props.params;
  const { make, meal, date } = await props.searchParams;
  const carry = typeof meal === "string" && typeof date === "string" ? new URLSearchParams({ meal, date }).toString() : "";
  return <CookMode locale={await requestLocale()} recipeId={id} make={typeof make === "string" ? make : null} carry={carry} />;
}
