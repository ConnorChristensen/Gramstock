"use client";
// The box in a group that finds a category, product or recipe to put in it (E12). Each result says what it is, or why it
// would add nothing; one that is only unticked is ticked instead.
import { Search } from "lucide-react";
import { useId, useState } from "react";
import { Input } from "@gramstock/ui/components/input";
import type { RecipesMessages } from "./messages.ts";
import type { Hit } from "./template-model.ts";

const KIND_LABELS = { product: "kind_product", category: "kind_category", recipe: "kind_recipe" } as const;

export function GroupSearch(props: {
  t: RecipesMessages;
  label: string;
  find: (text: string) => readonly Hit[];
  /** What a food in the food list is called, to name the row a result is already in. */
  nameOf: (hit: Hit) => string;
  onPick: (hit: Hit) => void;
}) {
  const { t } = props;
  const id = useId();
  const [text, setText] = useState("");
  const [active, setActive] = useState(0);
  const hits = props.find(text);
  const current = Math.min(active, hits.length - 1);
  const optionId = (index: number) => `${id}-option-${String(index)}`;
  const open = text.trim() !== "";
  const isDone = ({ action }: Hit) => action.kind === "added" || action.kind === "in";
  const says = (hit: Hit): string => {
    const { action, food } = hit;
    switch (action.kind) {
      case "added":
        return t("hit_added");
      case "in":
        return t("hit_in", { name: props.nameOf(hit) });
      case "tick":
        return t("hit_tick", { name: props.nameOf(hit) });
      case "add":
        return action.foods === null ? t(KIND_LABELS[food.kind]) : t("hit_category", { count: action.foods });
    }
  };
  const pick = (hit: Hit | undefined) => {
    if (hit !== undefined && !isDone(hit)) {
      props.onPick(hit);
      setText("");
      setActive(0);
    }
  };
  return (
    <div className="flex flex-col gap-1">
      <div className="relative">
        <Search className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <Input
          role="combobox"
          aria-label={props.label}
          aria-expanded={open}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-activedescendant={open && current >= 0 ? optionId(current) : undefined}
          autoComplete="off"
          className="h-11 ps-8 md:h-9"
          placeholder={t("group_search_placeholder")}
          value={text}
          onChange={(event) => { setText(event.target.value); setActive(0); }}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              setActive(Math.max(0, Math.min(hits.length - 1, current + (event.key === "ArrowDown" ? 1 : -1))));
            } else if (event.key === "Enter") {
              // Enter picks a result; it never saves the template from here.
              event.preventDefault();
              pick(hits[current]);
            } else if (event.key === "Escape") {
              setText("");
            }
          }}
        />
      </div>
      <ul id={`${id}-list`} role="listbox" aria-label={props.label} className={open && hits.length > 0 ? "flex flex-col rounded-lg border p-1" : "hidden"}>
        {hits.map((hit, index) => (
          <li
            key={hit.food.id}
            id={optionId(index)}
            role="option"
            aria-selected={index === current}
            aria-disabled={isDone(hit)}
            className={`flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-md px-2 py-1 md:min-h-9 ${index === current ? "bg-muted" : ""} ${isDone(hit) ? "cursor-default text-muted-foreground" : ""}`}
            onPointerEnter={() => { setActive(index); }}
            onPointerDown={(event) => { event.preventDefault(); }}
            onClick={() => { pick(hit); }}
          >
            <span className="min-w-0 break-words">{hit.food.label}</span>
            <span className="shrink-0 text-xs text-muted-foreground">{says(hit)}</span>
          </li>
        ))}
      </ul>
      {open && hits.length === 0 ? <p role="status" className="text-sm text-muted-foreground">{t("group_search_none")}</p> : null}
    </div>
  );
}
