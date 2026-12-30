// An amount as it is typed: above 0, with a comma or a point and at most three decimals (ERD section 9). Nothing is
// guessed: what doesn't read is null. Empty is no amount.
export function parseAmount(text: string): { readonly ok: true; readonly value: number | null } | { readonly ok: false } {
  const trimmed = text.trim();
  if (trimmed === "") {
    return { ok: true, value: null };
  }
  if (!/^\d{1,9}([.,]\d{1,3})?$/u.test(trimmed)) {
    return { ok: false };
  }
  const value = Number(trimmed.replace(",", "."));
  return value > 0 ? { ok: true, value } : { ok: false };
}
