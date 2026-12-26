// The four marks of a day or a week (F6): a letter, a colour and an icon, and the words to a screen reader.
import type { Mark as MarkValue } from "@gramstock/nutrition-contract/values";
import { Mark } from "@gramstock/ui/components/mark";
import type { PlannerMessages } from "./messages.ts";
import { markLabel, MARKED, type Marked } from "./nutrition.ts";

export function Badges(props: { t: PlannerMessages; marks: Partial<Readonly<Record<Marked, MarkValue | null>>> }) {
  const { t } = props;
  return (
    <span className="flex flex-wrap items-center gap-0.5">
      {MARKED.map((code) => {
        const mark = props.marks[code];
        return mark === undefined || mark === null ? null : (
          <Mark
            key={code}
            level={mark.status === "data_missing" ? "none" : mark.status}
            direction={mark.status === "data_missing" ? null : mark.side}
            letter={t(`letter_${code}`)}
            label={markLabel(t, code, mark)}
          />
        );
      })}
    </span>
  );
}
