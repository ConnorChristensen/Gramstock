import { ExpiringView } from "@gramstock/stock-ui/expiring-view";
import { requestLocale } from "../../locale.ts";

// The list is read in the browser, so the page itself has nothing to fetch.
export const dynamic = "force-dynamic";

export default async function Page() {
  return <ExpiringView locale={await requestLocale()} />;
}
