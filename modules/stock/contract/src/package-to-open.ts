// D5: which package an "open" scan opens, for the scan screen and the host's phone scanner (D17) alike.

/** What the choice depends on; both a package record and its wire form have these. */
interface Openable {
  readonly removed_at: unknown;
  readonly opened_at: unknown;
  readonly frozen: boolean;
  readonly remaining: number;
}

/**
 * `packages` come in the order deductions draw from them, so the first sealed one, not frozen and not probably empty, is the one
 * that would be used next once the open ones are gone. Null when every package is open, frozen or empty.
 */
export function packageToOpen<Package extends Openable>(packages: readonly Package[]): Package | null {
  return packages.find((pack) => pack.removed_at === null && pack.opened_at === null && !pack.frozen && pack.remaining !== 0) ?? null;
}
