// Resolving shortfalls (D11): the food no longer shows "check stock".
import type { ShortfallQuery, StockTransaction } from "@gramstock/stock-contract/storage";
import type { Timestamp } from "@gramstock/shared/dates";
import { publish } from "./events.ts";
import { nextVersion } from "./support.ts";

export async function resolveShortfalls(tx: StockTransaction, stamp: Timestamp, query: ShortfallQuery): Promise<void> {
  for (const row of await tx.listShortfalls(query)) {
    await tx.updateShortfall({ ...row, resolved_at: stamp, updated_at: nextVersion(stamp, row.updated_at) });
    await publish(tx, stamp, { type: "stock.shortfall.resolved", subject: row.food_id, data: {} });
  }
}
