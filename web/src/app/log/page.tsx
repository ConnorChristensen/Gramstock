import { requestLocale } from "../../locale.ts";
import { Log } from "./log.tsx";

export const dynamic = "force-dynamic";

/** `?recipe=` starts with a recipe, `&make=` the finished weight to make; `&meal=&date=` the planned meal being cooked. */
export default async function Page(props: { searchParams: Promise<{ recipe?: string | string[]; make?: string | string[]; meal?: string | string[]; date?: string | string[] }> }) {
  const { recipe, make, meal, date } = await props.searchParams;
  return (
    <Log
      locale={await requestLocale()}
      recipeId={typeof recipe === "string" ? recipe : null}
      make={typeof make === "string" ? make : null}
      meal={typeof meal === "string" && typeof date === "string" ? { entry: meal, date } : null}
    />
  );
}
