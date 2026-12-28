// A group's minimum and maximum (E12), each a box with a step down and up, and the sentence saying what a bowl then gets.
import { Minus, Plus, X } from "lucide-react";
import { useId } from "react";
import { Button } from "@gramstock/ui/components/button";
import { Input } from "@gramstock/ui/components/input";
import { FieldError } from "./editor-parts.tsx";
import type { RecipesMessages } from "./messages.ts";
import { countsOf, type Counts } from "./template-model.ts";

export interface PartCountsProps {
  readonly t: RecipesMessages;
  /** What the part is called, to name its boxes. */
  readonly name: string;
  readonly min: string;
  /** Null when the group has no maximum. */
  readonly max: string | null;
  /** How many foods the group allows. */
  readonly foods: number;
  readonly onChange: (patch: { min?: string; max?: string | null }) => void;
}

/** What a bowl gets from this part, or what is wrong with the numbers. */
function sentence(t: RecipesMessages, { min, max, problem }: Counts, foods: number): { text: string; wrong: boolean } {
  if (problem !== null || min === null || max === null) {
    const wrong = problem ?? "min_invalid";
    return { text: t(`counts_${wrong}`), wrong: true };
  }
  if (foods === 0) {
    return { text: t("counts_nothing"), wrong: false };
  }
  if (min > foods) {
    return { text: t("counts_min_above_foods", { foods, min }), wrong: true };
  }
  if (foods === 1) {
    return { text: t(min === 0 ? "counts_if_any" : "counts_always"), wrong: false };
  }
  if (max === Infinity) {
    return { text: min === 0 ? t("counts_any") : t("counts_at_least", { min }), wrong: false };
  }
  const gets = min === max ? t("counts_exact", { count: min }) : min === 0 ? t("counts_up_to", { count: max }) : t("counts_between", { min, max });
  return { text: max > foods ? `${gets} ${t("counts_only", { count: foods })}` : gets, wrong: false };
}

export function PartCounts(props: PartCountsProps) {
  const { t, name, foods } = props;
  const counts = countsOf(props);
  const { min, max } = counts;
  const said = sentence(t, counts, foods);
  const id = useId();
  // The buttons never step to numbers that can't be saved.
  const most = Math.max(1, foods);
  // An empty box has nothing to step down from, and steps up to the first number it can hold.
  const noMin = props.min.trim() === "";
  const noMax = props.max === null || props.max.trim() === "";
  const firstMax = Math.max(1, min ?? 0);
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
        <Count
          label={t("min_label")}
          name={t("min_for", { name })}
          lessName={t("min_less", { name })}
          moreName={t("min_more", { name })}
          value={props.min}
          invalid={min === null || (max !== null && min > max) || (foods > 0 && min > foods)}
          describedBy={id}
          less={min === null || min <= 0 ? null : min - 1}
          more={min === null || min >= Math.min(max ?? most, most) ? null : noMin ? Math.min(1, max ?? most) : min + 1}
          onChange={(value) => { props.onChange({ min: value }); }}
        />
        {props.max === null ? (
          <Button type="button" variant="outline" className="h-11" aria-label={t("max_add_for", { name })} onClick={() => { props.onChange({ max: "" }); }}>
            <Plus className="size-4" aria-hidden="true" />
            {t("max_add")}
          </Button>
        ) : (
          <div className="flex items-center gap-1">
            <Count
              label={t("max_label")}
              name={t("max_for", { name })}
              lessName={t("max_less", { name })}
              moreName={t("max_more", { name })}
              value={props.max}
              invalid={max === null || (min !== null && min > max)}
              describedBy={id}
              less={noMax || max === null || max <= firstMax ? null : max - 1}
              more={max === null || (!noMax && max >= most) ? null : noMax ? firstMax : max + 1}
              onChange={(value) => { props.onChange({ max: value }); }}
            />
            <Button type="button" variant="ghost" size="icon" className="size-11" aria-label={t("max_remove_for", { name })} onClick={() => { props.onChange({ max: null }); }}>
              <X className="size-4" aria-hidden="true" />
            </Button>
          </div>
        )}
      <div id={id}>{said.wrong ? <FieldError text={said.text} /> : <p className="text-muted-foreground">{said.text}</p>}</div>
    </div>
  );
}

function Count(props: {
  label: string;
  name: string;
  lessName: string;
  moreName: string;
  value: string;
  invalid: boolean;
  describedBy: string;
  /** What a step down or up gives; null when there is no such step. */
  less: number | null;
  more: number | null;
  onChange: (value: string) => void;
}) {
  const step = (to: number | null, name: string, icon: typeof Minus) => {
    const Icon = icon;
    return (
      <Button type="button" variant="outline" size="icon" className="size-11" aria-label={name} disabled={to === null} onClick={() => { props.onChange(String(to)); }}>
        <Icon className="size-4" aria-hidden="true" />
      </Button>
    );
  };
  return (
    <div className="flex items-center gap-1">
      <span className="me-1 font-medium">{props.label}</span>
      {step(props.less, props.lessName, Minus)}
      <Input className="h-11 w-14 text-center" inputMode="numeric" autoComplete="off" aria-label={props.name} aria-invalid={props.invalid} aria-describedby={props.describedBy} value={props.value} onChange={(event) => { props.onChange(event.target.value); }} />
      {step(props.more, props.moreName, Plus)}
    </div>
  );
}
