// The star on a required box. Screen readers get `aria-required` on the box itself, so the star is only for the eye.
export function RequiredMark() {
  return <span aria-hidden="true" className="text-destructive">{" *"}</span>;
}
