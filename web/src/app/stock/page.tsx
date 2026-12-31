import { dehydrate, HydrationBoundary, QueryClient } from "@tanstack/react-query";
import { headers } from "next/headers";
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

/** `?filter=` opens the view on one status, as Home's lines do. */
export default async function Page(props: { searchParams: Promise<{ filter?: string | string[] }> }) {
  const { filter } = await props.searchParams;
  const locale = await requestLocale();
  const cookie = (await headers()).get("cookie");
  const api = createApi(hostUrl, cookie === null ? {} : { cookie });
  // The server fetches what the view shows first, so the page arrives with its data; the browser then keeps it fresh.
  const queryClient = new QueryClient();
  // If the host does not answer, the view in the browser asks again and says so.
  await quietly(queryClient.query(api.stock.listPackages.queryOptions({ input: {} })));
  const packages = queryClient.getQueryData(api.stock.listPackages.queryKey({ input: {} })) ?? [];
  // The same IDs, in the same order, as the view asks for, so the browser finds this answer waiting.
  const productIds = [...new Set(packages.map((row) => row.product_id))].sort();
  await Promise.all([
    quietly(queryClient.query(api.stock.expiryList.queryOptions({ input: {} }))),
    quietly(queryClient.query(api.catalog.listFoods.queryOptions())),
    quietly(queryClient.query(api.catalog.listMemberships.queryOptions())),
    productIds.length === 0 ? Promise.resolve() : quietly(queryClient.query(api.catalog.getFoods.queryOptions({ input: { ids: productIds } }))),
  ]);
  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <StockView locale={locale} filter={typeof filter === "string" ? filter : undefined} />
    </HydrationBoundary>
  );
}
