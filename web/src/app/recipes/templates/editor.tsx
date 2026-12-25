"use client";
// The template editor with where it leads: to its page after a save, to the list after a delete.
import { useRouter } from "next/navigation";
import type { Locale } from "@gramstock/recipes-ui/messages";
import { TemplateEditor } from "@gramstock/recipes-ui/template-editor";

export function Editor(props: { locale: Locale; templateId?: string }) {
  const router = useRouter();
  return <TemplateEditor locale={props.locale} templateId={props.templateId} onSaved={(id) => { router.push(`/recipes/templates/${id}`); }} onDeleted={() => { router.push("/recipes"); }} />;
}
