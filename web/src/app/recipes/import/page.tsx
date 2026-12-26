import { requestLocale } from "../../../locale.ts";
import { Importer } from "../importer.tsx";

export const dynamic = "force-dynamic";

export default async function Page() {
  return <Importer locale={await requestLocale()} />;
}
