import { requestLocale } from "../../../locale.ts";
import { NewRecipe } from "./choice.tsx";

export const dynamic = "force-dynamic";

export default async function Page() {
  return <NewRecipe locale={await requestLocale()} />;
}
