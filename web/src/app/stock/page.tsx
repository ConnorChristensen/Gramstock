import { dehydrate, HydrationBoundary, QueryClient } from "@tanstack/react-query";
import { StockView } from "@gramstock/stock-ui/stock-view";
import { createApi, hostUrl } from "../../api/clients.ts";
import { requestLocale } from "../../locale.ts";

// Shows the household's data, so it is made for each request, never when the app is built.
export const dynamic = "force-dynamic";

/** A fetch the page can do without: if it fails the browser asks again, and shows the error there. */
function quietly(request: Promise<unknown>): Promise<void> {
  return request.then(
    () => undefined,
    () => undefined,
  );
}

export default async function Page() {
  const locale = await requestLocale();
  const api = createApi(hostUrl);
  // The server fetches what the view shows first, so the page arrives with its data; the browser then keeps it fresh.
  const queryClient = new QueryClient();
  const packages = await queryClient.query(api.stock.listPackages.queryOptions({ input: {} }));
  const productIds = [...new Set(packages.map((row) => row.product_id))];
  await Promise.all([
    quietly(queryClient.query(api.stock.expiryList.queryOptions({ input: { within_days: 7 } }))),
    ...productIds.map((id) => quietly(queryClient.query(api.catalog.getFood.queryOptions({ input: { id } })))),
    ...productIds.map((id) => quietly(queryClient.query(api.stock.effectiveShelfLife.queryOptions({ input: { food_id: id } })))),
  ]);
  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <StockView locale={locale} />
    </HydrationBoundary>
  );
}
