// A box for an amount with its unit inside it.
import type { Measure } from "@gramstock/shared/amounts/shared";
import { Input } from "@gramstock/ui/components/input";

export function AmountBox(props: { id?: string; label?: string; unit: Measure; value: string; invalid: boolean; onChange: (value: string) => void }) {
  return (
    <div className="relative w-28 shrink-0">
      <Input id={props.id} className="h-11 pe-9 text-end" inputMode="decimal" aria-label={props.label} aria-invalid={props.invalid} value={props.value} onChange={(event) => { props.onChange(event.target.value); }} />
      <span className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground" aria-hidden="true">{props.unit}</span>
    </div>
  );
}
