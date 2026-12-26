"use client";
// The paste screen with where it leads: the shell owns the addresses, so it moves on to the recipe after an import.
import { useRouter } from "next/navigation";
import { ImportPage } from "@gramstock/recipes-ui/import-page";
import type { Locale } from "@gramstock/recipes-ui/messages";

export function Importer(props: { locale: Locale }) {
  const router = useRouter();
  return <ImportPage locale={props.locale} onImported={(id) => { router.push(`/recipes/${id}`); }} />;
}
