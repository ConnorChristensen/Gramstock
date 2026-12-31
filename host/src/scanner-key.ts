// The key in the household's scanner address (D17): a scanner app can't sign in, so the address it posts to holds a
// secret. There is one for the household, of which only the hash is kept, and a new one ends the old.
import { timestampFromMillis } from "@gramstock/shared/dates";
import { hashToken, newToken } from "@gramstock/shared/tokens";
import { uuidv7 } from "@gramstock/shared/uuid";
import type { HostDatabase } from "./database.ts";
import { hostScannerKey } from "./schema.ts";

export interface ScannerKey {
  /** Makes a new key and returns it, the only time it is told. */
  readonly replace: () => Promise<string>;
  /** When the key in use was made, or null. */
  readonly createdAt: () => string | null;
  readonly matches: (key: string) => Promise<boolean>;
}

export function createScannerKey(db: HostDatabase, now: () => number): ScannerKey {
  const row = () => db.select().from(hostScannerKey).get() ?? null;
  return {
    replace: async () => {
      const key = newToken();
      const key_hash = await hashToken(key);
      db.transaction((tx) => {
        tx.delete(hostScannerKey).run();
        tx.insert(hostScannerKey).values({ id: uuidv7(), key_hash, created_at: timestampFromMillis(now()) }).run();
      });
      return key;
    },
    createdAt: () => row()?.created_at ?? null,
    matches: async (key) => {
      const hash = await hashToken(key);
      return row()?.key_hash === hash;
    },
  };
}
