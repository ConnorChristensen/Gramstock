import { requestLocale } from "../../locale.ts";
import { SignIn } from "./view.tsx";

/** `?next=` is where the person was when their session ended. */
export default async function Page(props: { searchParams: Promise<{ next?: string | string[] }> }) {
  const { next } = await props.searchParams;
  return <SignIn locale={await requestLocale()} next={typeof next === "string" ? next : undefined} />;
}
