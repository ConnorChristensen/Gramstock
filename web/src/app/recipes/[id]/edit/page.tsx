import { requestLocale } from "../../../../locale.ts";
import { Editor } from "../../editor.tsx";

export const dynamic = "force-dynamic";

/** `?meal=&date=` is the planned meal whose Cook opened it. */
export default async function Page(props: { params: Promise<{ id: string }>; searchParams: Promise<{ meal?: string | string[]; date?: string | string[] }> }) {
  const { id } = await props.params;
  const { meal, date } = await props.searchParams;
  return <Editor locale={await requestLocale()} recipeId={id} meal={typeof meal === "string" && typeof date === "string" ? { entry: meal, date } : null} />;
}
