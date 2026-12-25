import { requestLocale } from "../../../../locale.ts";
import { Template } from "../template-view.tsx";

// The template is read in the browser, so the page itself has nothing to fetch.
export const dynamic = "force-dynamic";

export default async function Page(props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  return <Template locale={await requestLocale()} templateId={id} />;
}
