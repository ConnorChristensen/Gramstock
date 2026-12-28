// "Who skips" in the add panel (F2a): everyone without a meal in the slot, ticked to start with.
import { useId } from "react";
import type { PersonRecord } from "@gramstock/identity-contract/records";
import type { PersonId } from "@gramstock/shared/ids";
import { PersonMark } from "@gramstock/ui/components/person-mark";
import { REQUIRED } from "./format.ts";
import type { PlannerMessages } from "./messages.ts";

export function SkipFields(props: {
  t: PlannerMessages;
  people: readonly PersonRecord[];
  /** Who has a meal in the slot, and who skips it already: neither is chosen here. */
  eating: ReadonlySet<PersonId>;
  skipping: ReadonlySet<PersonId>;
  left: ReadonlySet<PersonId>;
  leave: (left: ReadonlySet<PersonId>) => void;
}) {
  const { t, eating, skipping, left } = props;
  const id = useId();
  return (
    <fieldset className="flex flex-col">
      <legend className="text-sm font-medium">{t("skip_who")}{REQUIRED}</legend>
      {props.people.map((person) => {
        const taken = eating.has(person.id) ? t("skip_has_meal") : skipping.has(person.id) ? t("skip_already") : null;
        return (
          <div key={person.id} className="flex min-h-11 items-center gap-3 border-t py-2">
            <input
              id={`${id}-${person.id}`}
              type="checkbox"
              className="size-5 accent-primary"
              aria-describedby={taken === null ? undefined : `${id}-${person.id}-note`}
              disabled={taken !== null}
              checked={taken === null ? !left.has(person.id) : skipping.has(person.id)}
              onChange={(event) => {
                const next = new Set(left);
                if (event.target.checked) {
                  next.delete(person.id);
                } else {
                  next.add(person.id);
                }
                props.leave(next);
              }}
            />
            <PersonMark name={person.display_name} colour={person.colour} className="size-7 text-xs" />
            <label htmlFor={`${id}-${person.id}`} className="min-w-0 flex-1 truncate"><bdi>{person.display_name}</bdi></label>
            {taken === null ? null : <span id={`${id}-${person.id}-note`} className="text-sm text-muted-foreground">{taken}</span>}
          </div>
        );
      })}
    </fieldset>
  );
}
