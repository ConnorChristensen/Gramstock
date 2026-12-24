import { PlanView } from "@gramstock/planner-ui/plan-view";
import { requestLocale } from "../../locale.ts";

// The plan is read in the browser, so the page itself has nothing to fetch.
export const dynamic = "force-dynamic";

/** `?add=<recipe id>` opens the plan with that recipe to add; `?date=` on the week of that day. */
export default async function Page(props: { searchParams: Promise<{ add?: string | string[]; date?: string | string[] }> }) {
  const { add, date } = await props.searchParams;
  return <PlanView locale={await requestLocale()} recipe={typeof add === "string" ? add : undefined} date={typeof date === "string" ? date : undefined} />;
}
