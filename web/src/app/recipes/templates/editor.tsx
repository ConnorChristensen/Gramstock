"use client";
// The template editor with where it leads: back to the list, which is where a template is opened from.
import { useRouter } from "next/navigation";
import type { Locale } from "@gramstock/recipes-ui/messages";
import { TemplateEditor } from "@gramstock/recipes-ui/template-editor";

export function Editor(props: { locale: Locale; templateId?: string }) {
  const router = useRouter();
  const toList = () => { router.push("/recipes"); };
  return <TemplateEditor locale={props.locale} templateId={props.templateId} onSaved={toList} onDeleted={toList} />;
}
