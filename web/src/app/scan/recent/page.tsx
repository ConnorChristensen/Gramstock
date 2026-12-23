import { RecentView } from "@gramstock/stock-ui/recent-view";
import { requestLocale } from "../../../locale.ts";

// The list is fetched and refetched in the browser, so the page has nothing to fetch.
export const dynamic = "force-dynamic";

export default async function Page() {
  return <RecentView locale={await requestLocale()} />;
}
