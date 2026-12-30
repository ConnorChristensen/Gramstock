import { requestLocale } from "../../../../locale.ts";
import { Editor } from "../../editor.tsx";

export const dynamic = "force-dynamic";

export default async function Page() {
  return <Editor locale={await requestLocale()} />;
}
