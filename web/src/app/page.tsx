import { catalogClient } from "../api/catalog.ts";
import { Foods } from "./foods.tsx";

// Shows the household's data, so it is made for each request, never when the app is built.
export const dynamic = "force-dynamic";

export default async function Page() {
  const { client } = catalogClient(() => process.env["GRAMSTOCK_HOST_URL"] ?? "http://127.0.0.1:3000");
  const foods = await client.browse({});
  return (
    <>
      <p>{String(foods.length)}</p>
      <Foods />
    </>
  );
}
