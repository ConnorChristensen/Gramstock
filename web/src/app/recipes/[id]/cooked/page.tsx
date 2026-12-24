import { requestLocale } from "../../../../locale.ts";
import { Cooked } from "../../cooked.tsx";

export const dynamic = "force-dynamic";

export default async function Page(props: { params: Promise<{ id: string }>; searchParams: Promise<{ make?: string | string[] }> }) {
  const { id } = await props.params;
  const { make } = await props.searchParams;
  return <Cooked locale={await requestLocale()} recipeId={id} make={typeof make === "string" ? make : null} />;
}
