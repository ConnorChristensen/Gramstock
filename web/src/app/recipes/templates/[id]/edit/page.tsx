import { requestLocale } from "../../../../../locale.ts";
import { Editor } from "../../editor.tsx";

export const dynamic = "force-dynamic";

export default async function Page(props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  return <Editor locale={await requestLocale()} templateId={id} />;
}
