// Whose plan is shown: everyone's, or one person's, among those with nutrition on (F6, A4).
import type { PersonRecord } from "@gramstock/identity-contract/records";
import { PersonId } from "@gramstock/shared/ids";
import type { PlannerMessages } from "./messages.ts";

export function PersonSelect(props: { t: PlannerMessages; people: readonly PersonRecord[]; value: PersonId | null; pick: (person: PersonId | null) => void }) {
  const { t } = props;
  return (
    <select
      aria-label={t("person_select")}
      className="h-11 rounded-lg border bg-background px-2 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      value={props.value ?? ""}
      onChange={(event) => { props.pick(PersonId.safeParse(event.target.value).data ?? null); }}
    >
      <option value="">{t("everyone")}</option>
      {props.people.map((person) => (
        <option key={person.id} value={person.id}>{person.display_name}</option>
      ))}
    </select>
  );
}
