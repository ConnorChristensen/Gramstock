import type { Metadata } from "next";
import { requestLocale } from "../../../locale.ts";
import { Join } from "./view.tsx";

/** The address holds the link's token, so no other site is told it. */
export const metadata: Metadata = { referrer: "no-referrer" };

export default async function Page(props: { params: Promise<{ token: string }> }) {
  const { token } = await props.params;
  return <Join locale={await requestLocale()} token={token} />;
}
