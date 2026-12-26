import { PlanView } from "@gramstock/planner-ui/plan-view";
import { requestLocale } from "../../locale.ts";

// The plan is read in the browser, so the page itself has nothing to fetch.
export const dynamic = "force-dynamic";

/** `?add=<recipe id>` or `?template=<template id>` opens the plan with it to add; `?date=` on the week of that day, `?meal=<meal id>` with that meal open. */
export default async function Page(props: { searchParams: Promise<{ add?: string | string[]; template?: string | string[]; date?: string | string[]; meal?: string | string[] }> }) {
  const { add, template, date, meal } = await props.searchParams;
  return <PlanView locale={await requestLocale()} recipe={typeof add === "string" ? add : undefined} template={typeof template === "string" ? template : undefined} date={typeof date === "string" ? date : undefined} meal={typeof meal === "string" ? meal : undefined} />;
}
