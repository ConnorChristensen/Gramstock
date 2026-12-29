import { TodayMeals } from "@gramstock/planner-ui/today-meals";
import { WeekPlanLink } from "@gramstock/planner-ui/week-plan-link";
import { LogMealLink } from "@gramstock/recipes-ui/log-meal-link";
import { SeeAllInStock } from "@gramstock/stock-ui/attention";
import { HomeView } from "@gramstock/today-ui/home-view";
import { requestLocale } from "../../locale.ts";
import { Attention } from "./attention.tsx";

// Home is read in the browser, so the page itself has nothing to fetch.
export const dynamic = "force-dynamic";

/** Home belongs to no module, so the shell puts each installed module's part into it (H). */
export default async function Page() {
  const locale = await requestLocale();
  return (
    <HomeView
      locale={locale}
      actions={
        <>
          <LogMealLink locale={locale} />
          <WeekPlanLink locale={locale} />
        </>
      }
      meals={<TodayMeals locale={locale} />}
      attention={<Attention locale={locale} />}
      footer={<SeeAllInStock locale={locale} />}
    />
  );
}
