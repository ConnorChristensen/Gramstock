import { requestLocale } from "../../../../locale.ts";
import { AiImport } from "./import.tsx";

export const dynamic = "force-dynamic";

export default async function Page() {
  return <AiImport locale={await requestLocale()} />;
}
