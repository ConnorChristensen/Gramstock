"use client";
// The box that chooses one food: a product or a category at any level, a recipe's dish among them. For a recipe's ingredient it
// can also make a new category in place, saved with the recipe (B16, web/docs/patterns.md).
import { Search } from "lucide-react";
import { useId, useState } from "react";
import { exactFirst, foldText, normalizeText } from "@gramstock/shared/text";
import { Badge } from "@gramstock/ui/components/badge";
import { Input } from "@gramstock/ui/components/input";
import type { LineFood } from "./editor-model.ts";
import type { RecipesMessages } from "./messages.ts";

/** The most foods listed at once: past it, the person types more. */
const MOST_LISTED = 6;
/** A food's name has at most this many characters. */
const MAX_FOOD_NAME = 200;
const KIND_LABELS = { product: "kind_product", category: "kind_category", recipe: "kind_recipe" } as const;

export interface FoodChoice {
  readonly food: LineFood;
  /** A recipe's dish is a product; the template editor says it is a recipe. */
  readonly kind: "product" | "category" | "recipe";
  /** As shown, in the person's pattern. */
  readonly label: string;
  /** The food's name alone, which a product's label holds more than. */
  readonly name: string;
}

export function FoodPicker(props: {
  t: RecipesMessages;
  /** The line's food as shown, or "" while there is none. */
  chosen: string;
  isNew: boolean;
  /** Take the focus when first drawn, which opens the list. */
  autoFocus: boolean;
  invalid: boolean;
  choices: readonly FoodChoice[];
  loading: boolean;
  failed: boolean;
  onChoose: (food: LineFood | null) => void;
  /** Left out where no food can be made from the box. */
  onCreate?: (name: string) => void;
  /** What the box chooses, when it isn't an ingredient's food. */
  label?: string;
  placeholder?: string;
  /** Said when nothing matches. */
  none?: string;
}) {
  const { t } = props;
  const id = useId();
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const name = normalizeText(text).trim();
  const wanted = foldText(name);
  const matches = exactFirst(props.choices.filter((choice) => wanted === "" || foldText(choice.label).includes(wanted)), name, (choice) => [choice.label, choice.name]);
  const listed = matches.slice(0, MOST_LISTED);
  // A category may share a product's name, so only a category of that name stands in the way of making one.
  const creatable = props.onCreate !== undefined && name !== "" && name.length <= MAX_FOOD_NAME && !props.loading && !props.choices.some((choice) => choice.kind === "category" && foldText(choice.label) === wanted);
  const count = listed.length + (creatable ? 1 : 0);
  const current = Math.min(active, count - 1);
  const optionId = (index: number) => `${id}-option-${String(index)}`;
  const choose = (index: number) => {
    const choice = listed[index];
    if (choice !== undefined) {
      props.onChoose(choice.food);
    } else if (creatable) {
      props.onCreate?.(name);
    } else {
      return;
    }
    setText("");
    setOpen(false);
  };
  return (
    <div className="relative">
      <Search className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
      <Input
        role="combobox"
        aria-label={props.label ?? t("food_label")}
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={open && current >= 0 ? optionId(current) : undefined}
        aria-invalid={props.invalid}
        autoComplete="off"
        autoFocus={props.autoFocus}
        className={`h-11 ps-8 md:h-9 ${props.isNew ? "pe-16" : ""}`}
        placeholder={props.placeholder ?? t("food_placeholder")}
        value={props.chosen === "" ? text : props.chosen}
        onFocus={() => { setOpen(props.chosen === ""); }}
        onClick={() => { setOpen(true); }}
        onBlur={() => { setOpen(false); }}
        onChange={(event) => {
          setText(event.target.value);
          if (props.chosen !== "") {
            props.onChoose(null);
          }
          setActive(0);
          setOpen(true);
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            setActive(open ? Math.max(0, Math.min(count - 1, current + (event.key === "ArrowDown" ? 1 : -1))) : 0);
            setOpen(true);
          } else if (event.key === "Enter") {
            // Enter chooses a food; it never saves the recipe from here.
            event.preventDefault();
            if (open) {
              choose(current);
            }
          } else if (event.key === "Escape") {
            setOpen(false);
          }
        }}
      />
      {props.isNew ? <Badge variant="secondary" className="pointer-events-none absolute end-2 top-1/2 -translate-y-1/2">{t("new_badge")}</Badge> : null}
      {open ? (
        // Pressing in the list must not take focus from the box, which would close the list before the choice is made.
        <div className="absolute inset-x-0 top-full z-20 mt-1 flex flex-col rounded-lg border bg-popover p-1 text-sm shadow-lg" onMouseDown={(event) => { event.preventDefault(); }}>
          <div id={`${id}-list`} role="listbox" aria-label={props.label ?? t("food_label")} className="flex flex-col">
            {listed.map((choice, index) => (
              <button
                key={choice.food.id}
                id={optionId(index)}
                type="button"
                role="option"
                tabIndex={-1}
                aria-selected={index === current}
                className={`flex min-h-11 items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-start md:min-h-9 ${index === current ? "bg-muted" : ""}`}
                onClick={() => { choose(index); }}
              >
                <span className="min-w-0 break-words">{choice.label}</span>
                <span className="shrink-0 text-muted-foreground">{t(KIND_LABELS[choice.kind])}</span>
              </button>
            ))}
            {creatable ? (
              <button
                id={optionId(listed.length)}
                type="button"
                role="option"
                tabIndex={-1}
                aria-selected={current === listed.length}
                className={`flex min-h-11 items-center rounded-md px-2.5 py-1.5 text-start font-medium md:min-h-9 ${current === listed.length ? "bg-muted" : ""}`}
                onClick={() => { choose(listed.length); }}
              >
                {t("create_category", { name })}
              </button>
            ) : null}
          </div>
          {matches.length > MOST_LISTED ? <p className="px-2.5 py-1 text-muted-foreground">{t("picker_more", { count: matches.length - MOST_LISTED })}</p> : null}
          {creatable ? <p className="border-t px-2.5 py-1.5 text-muted-foreground">{t("categories_hint")}</p> : null}
          {count > 0 ? null : <p className="px-2.5 py-2 text-muted-foreground">{props.failed ? t("picker_failed") : props.loading ? t("loading") : (props.none ?? t("picker_none"))}</p>}
        </div>
      ) : null}
    </div>
  );
}
