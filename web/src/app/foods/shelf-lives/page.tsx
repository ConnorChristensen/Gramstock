import { ShelfLives } from "@gramstock/catalog-ui/shelf-lives";
import { requestLocale } from "../../../locale.ts";

// The shelf lives are read in the browser, so the page itself has nothing to fetch.
export const dynamic = "force-dynamic";

export default async function Page() {
  return <ShelfLives locale={await requestLocale()} />;
}
