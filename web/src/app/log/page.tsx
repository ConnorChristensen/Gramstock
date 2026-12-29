import { requestLocale } from "../../locale.ts";
import { Log } from "./log.tsx";

export const dynamic = "force-dynamic";

/** `?recipe=` starts with a recipe, `?template=` with a template, `&make=` the finished weight to make; `&meal=&date=` the planned meal being cooked. */
export default async function Page(props: { searchParams: Promise<{ recipe?: string | string[]; template?: string | string[]; make?: string | string[]; meal?: string | string[]; date?: string | string[] }> }) {
  const { recipe, template, make, meal, date } = await props.searchParams;
  return (
    <Log
      locale={await requestLocale()}
      recipeId={typeof recipe === "string" ? recipe : null}
      templateId={typeof template === "string" ? template : null}
      make={typeof make === "string" ? make : null}
      meal={typeof meal === "string" && typeof date === "string" ? { entry: meal, date } : null}
    />
  );
}
