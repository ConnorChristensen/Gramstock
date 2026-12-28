// A select that is searched by typing: the box shows what is chosen, and opens a list that the text narrows. Our own, not
// shadcn's.
import { ChevronsUpDown } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { exactFirst, foldText, normalizeText } from "@gramstock/shared/text";
import { Badge } from "@gramstock/ui/components/badge";
import { Input } from "@gramstock/ui/components/input";

export interface Choice {
  readonly value: string;
  readonly label: string;
  /** Its name alone, where the label holds more. Typed exactly, it comes first, as the whole label does. */
  readonly name?: string;
  /** More about it, under its name in the list and under the box. Not searched. */
  readonly detail?: string;
  /** What kind of thing it is, where the list mixes them. */
  readonly badge?: string;
}

export function SearchSelect(props: { label: string; placeholder: string; empty: string; choices: readonly Choice[]; chosen: string | null; choose: (value: string | null) => void }) {
  const id = useId();
  // What is typed to narrow the list; null while the box shows the choice.
  const [text, setText] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const picked = props.choices.find((choice) => choice.value === props.chosen);
  // Only while the box shows the choice, not what is typed.
  const badge = text === null ? picked?.badge : undefined;
  const detail = text === null ? picked?.detail : undefined;
  const describedBy = [badge === undefined ? null : `${id}-badge`, detail === undefined ? null : `${id}-detail`].filter((each) => each !== null).join(" ");
  const wanted = foldText(normalizeText(text ?? "").trim());
  const matches = exactFirst(props.choices.filter((choice) => foldText(choice.label).includes(wanted)), wanted, (choice) => [choice.label, choice.name ?? choice.label]);
  const current = Math.min(active, matches.length - 1);
  const optionId = (index: number) => `${id}-option-${String(index)}`;
  useEffect(() => {
    // The arrows can walk past what the list shows. Only the list is scrolled, never the panel around it.
    const box = list.current;
    const item = box?.children[current];
    if (box && item instanceof HTMLElement) {
      box.scrollTop = Math.min(item.offsetTop, Math.max(box.scrollTop, item.offsetTop + item.offsetHeight - box.clientHeight));
    }
  }, [current, open]);
  const close = () => {
    setOpen(false);
    setText(null);
  };
  const choose = (index: number) => {
    const choice = matches[index];
    if (choice !== undefined) {
      props.choose(choice.value);
      close();
    }
  };
  const show = () => {
    if (!open) {
      setActive(Math.max(0, props.choices.findIndex((choice) => choice.value === props.chosen)));
      setOpen(true);
    }
  };
  return (
    <div className="flex flex-col gap-1">
      <div className="relative">
        <Input
          role="combobox"
          aria-label={props.label}
          aria-expanded={open}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-activedescendant={open && current >= 0 ? optionId(current) : undefined}
          autoComplete="off"
          dir="auto"
          aria-describedby={describedBy === "" ? undefined : describedBy}
          className={`max-md:h-11 ${badge === undefined ? "pe-8" : "pe-28"}`}
          placeholder={props.placeholder}
          value={text ?? picked?.label ?? ""}
          onClick={show}
          onBlur={close}
          onChange={(event) => {
            setText(event.target.value);
            setActive(0);
            setOpen(true);
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              if (open) {
                setActive(Math.max(0, Math.min(matches.length - 1, current + (event.key === "ArrowDown" ? 1 : -1))));
              }
              show();
            } else if (event.key === "Enter") {
              // Enter chooses from the list; it saves the form only once the list is closed.
              if (open) {
                event.preventDefault();
                choose(current);
              }
            } else if (event.key === "Escape") {
              // It closes the list only, not what the box is in.
              if (open) {
                event.stopPropagation();
              }
              close();
            }
          }}
        />
        {badge === undefined ? null : <Badge id={`${id}-badge`} variant="outline" className="pointer-events-none absolute end-8 top-1/2 max-w-20 -translate-y-1/2">{badge}</Badge>}
        <ChevronsUpDown className="pointer-events-none absolute end-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
      </div>
      {detail === undefined ? null : <p id={`${id}-detail`} className="text-muted-foreground">{detail}</p>}
      {open ? (
        // In the flow of the panel, so that its scrolling never cuts the list off. Pressing in it must not take focus from the box.
        <div className="rounded-lg border bg-popover p-1 shadow-lg" onMouseDown={(event) => { event.preventDefault(); }}>
          <div ref={list} id={`${id}-list`} role="listbox" aria-label={props.label} className="relative flex max-h-56 flex-col overflow-y-auto">
            {matches.map((choice, index) => (
              <button
                key={choice.value}
                id={optionId(index)}
                type="button"
                role="option"
                tabIndex={-1}
                aria-selected={choice.value === props.chosen}
                className={`flex min-h-11 shrink-0 items-center gap-2 rounded-md px-2.5 py-1.5 text-start md:min-h-9 ${index === current ? "bg-muted" : ""} ${choice.value === props.chosen ? "font-medium" : ""}`}
                onClick={() => { choose(index); }}
              >
                <span className="flex min-w-0 flex-1 flex-col break-words">
                  <bdi>{choice.label}</bdi>
                  {choice.detail === undefined ? null : <span className="font-normal text-muted-foreground">{choice.detail}</span>}
                </span>{" "}
                {choice.badge === undefined ? null : <Badge variant="outline">{choice.badge}</Badge>}
              </button>
            ))}
          </div>
          {matches.length === 0 ? <p className="px-2.5 py-2 text-muted-foreground">{props.empty}</p> : null}
        </div>
      ) : null}
    </div>
  );
}
