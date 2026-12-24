import { requestLocale } from "../../../../locale.ts";
import { Cooked } from "../../cooked.tsx";

export const dynamic = "force-dynamic";

/** `?make=` is the finished weight to make; `?meal=&date=` the planned meal being cooked. */
export default async function Page(props: { params: Promise<{ id: string }>; searchParams: Promise<{ make?: string | string[]; meal?: string | string[]; date?: string | string[] }> }) {
  const { id } = await props.params;
  const { make, meal, date } = await props.searchParams;
  return <Cooked locale={await requestLocale()} recipeId={id} make={typeof make === "string" ? make : null} meal={typeof meal === "string" && typeof date === "string" ? { entry: meal, date } : null} />;
}
