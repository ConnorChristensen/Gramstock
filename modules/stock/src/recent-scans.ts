// What was scanned in during the last hour, from any device (D16). Packages come from the `add` movements of
// scans; unknown barcodes are noted by the screen that read them, since nothing else of theirs is stored. A
// package taken back is not listed, and neither is a barcode that a product has by now.
import { RecordUnknownScanInput } from "@gramstock/stock-contract/inputs";
import type { RecentScan } from "@gramstock/stock-contract/inputs";
import type { Stock } from "@gramstock/stock-contract/api";
import type { CatalogForStock } from "@gramstock/stock-contract/catalog-port";
import type { DateType, MovementRecord, PackageRecord, UnknownScanRecord } from "@gramstock/stock-contract/records";
import type { StockStorage } from "@gramstock/stock-contract/storage";
import { timestampFromMillis, timestampToMillis } from "@gramstock/shared/dates";
import type { Timestamp } from "@gramstock/shared/dates";
import type { FoodId } from "@gramstock/shared/ids";
import { treeOf, viaCatalog } from "./catalog-access.ts";
import type { FoodTree } from "./catalog-access.ts";
import { publish } from "./events.ts";
import { resolveShelfLife, valueOf } from "./shelf-life.ts";
import { fail, parseInput, requirePermission } from "./support.ts";

const HOUR_MILLISECONDS = 3_600_000;

export interface RecentDeps {
  readonly storage: StockStorage;
  readonly catalog: CatalogForStock;
  readonly now: () => Timestamp;
}

export type RecentOperations = Pick<Stock, "recordUnknownScan" | "recentScans">;

interface Added {
  readonly movement: MovementRecord;
  readonly row: PackageRecord;
  readonly canUndo: boolean;
}

export function recentScanOperations({ storage, catalog, now }: RecentDeps): RecentOperations {
  const anHourBefore = (stamp: Timestamp): Timestamp => timestampFromMillis(timestampToMillis(stamp) - HOUR_MILLISECONDS);

  return {
    async recordUnknownScan(context, raw) {
      requirePermission(context, "stock:write");
      const input = parseInput(RecordUnknownScanInput, raw);
      await storage.transaction(async (tx) => {
        const existing = await tx.getUnknownScan(input.id);
        if (existing !== null) {
          if (existing.barcode !== input.barcode) {
            fail({ code: "unknown_scan_id_in_use", id: input.id });
          }
          return;
        }
        const stamp = now();
        await tx.deleteUnknownScansBefore(anHourBefore(stamp));
        await tx.insertUnknownScan({ id: input.id, barcode: input.barcode, person_id: context.person, occurred_at: stamp, created_at: stamp, updated_at: stamp });
        await publish(tx, stamp, { type: "stock.unknown_scan.recorded", subject: input.id, data: {} });
      });
    },

    async recentScans(context) {
      requirePermission(context, "stock:read");
      const stamp = now();
      const since = anHourBefore(stamp);
      const { added, unknown } = await storage.transaction(async (tx) => {
        const found: Added[] = [];
        for (const movement of await tx.listAddsSince(since)) {
          const row = await tx.getPackage(movement.package_id);
          // Removed with no `removed_as` is a package taken back: it was never there.
          if (row === null || row.added_via !== "scan" || (row.removed_at !== null && row.removed_as === null)) {
            continue;
          }
          const canUndo = row.removed_at === null && (await tx.listMovements(row.id)).length === 1;
          found.push({ movement, row, canUndo });
        }
        return { added: found, unknown: await tx.listUnknownScansSince(since) };
      });

      const trees: FoodTree[] = [];
      for (const product of new Set(added.map((entry) => entry.row.product_id))) {
        trees.push(await treeOf(catalog, context, product));
      }
      const dateTypes = await storage.transaction(async (tx) => {
        const found = new Map<FoodId, DateType | null>();
        for (const tree of trees) {
          found.set(tree.food, valueOf((await resolveShelfLife(tx, tree)).date_type));
        }
        return found;
      });

      // One line per barcode, its latest scan (`unknown` is oldest first), and only while no product has it.
      const latest = new Map<string, UnknownScanRecord>(unknown.map((scan) => [scan.barcode, scan]));
      const stillUnknown: UnknownScanRecord[] = [];
      for (const scan of latest.values()) {
        if ((await viaCatalog(() => catalog.findByBarcode(context, { barcode: scan.barcode }))) === null) {
          stillUnknown.push(scan);
        }
      }

      const lines: { at: Timestamp; id: string; item: RecentScan }[] = [
        ...added.map(({ movement, row, canUndo }) => ({
          at: movement.occurred_at,
          id: movement.id,
          item: { kind: "package" as const, package: row, added_at: movement.occurred_at, date_type: dateTypes.get(row.product_id) ?? null, can_undo: canUndo },
        })),
        ...stillUnknown.map((scan) => ({ at: scan.occurred_at, id: scan.id, item: { kind: "unknown" as const, id: scan.id, barcode: scan.barcode, scanned_at: scan.occurred_at } })),
      ];
      // Newest first; the IDs (UUIDv7) settle what happened in the same millisecond.
      lines.sort((a, b) => timestampToMillis(b.at) - timestampToMillis(a.at) || (a.id < b.id ? 1 : -1));
      return { now: stamp, items: lines.map((line) => line.item) };
    },
  };
}
