import { requestLocale } from "../../../../locale.ts";
import { Convert } from "./convert.tsx";

export const dynamic = "force-dynamic";

/** `?make=` is the batch to cook, and `?meal=&date=` the planned meal: both are carried on to cook mode. */
export default async function Page(props: { params: Promise<{ id: string }>; searchParams: Promise<{ make?: string | string[]; meal?: string | string[]; date?: string | string[] }> }) {
  const { id } = await props.params;
  const { make, meal, date } = await props.searchParams;
  const carry = new URLSearchParams({ ...(typeof make === "string" ? { make } : {}), ...(typeof meal === "string" && typeof date === "string" ? { meal, date } : {}) }).toString();
  return <Convert locale={await requestLocale()} recipeId={id} carry={carry} />;
}
