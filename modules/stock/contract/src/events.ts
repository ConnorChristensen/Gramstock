// Stock's events (ERD section 12): one per kind of visible change, short and without the new state. A
// receiver that needs more asks stock's API. Written with the change, in the same transaction
// (`stock_event`), and kept 30 days. The JSON Schema generated from `StockEvent` is committed.
import { z } from "zod";
import { eventSchema } from "@gramstock/shared/events";
import { FoodId, PackageId, ShelfLifeId, UnknownScanId } from "@gramstock/shared/ids";

export const StockEvent = z.discriminatedUnion("type", [
  /** A package was added, opened, frozen, thawed, drawn from, or taken out (D1, D5, D6, D7, D8). `product_id` tells which food's totals changed. */
  eventSchema("stock", "stock.package.changed", PackageId, z.object({ product_id: FoodId })),
  /** A food was short when cooking (D11). The subject is the food. */
  eventSchema("stock", "stock.shortfall.recorded", FoodId, z.object({})),
  /** A food's shortfall was resolved: it was scanned in, or the cook was undone. */
  eventSchema("stock", "stock.shortfall.resolved", FoodId, z.object({})),
  /** An unknown barcode was scanned in (D16). */
  eventSchema("stock", "stock.unknown_scan.recorded", UnknownScanId, z.object({})),
  /** What a product picked changed, or the values that are its own (C2). */
  eventSchema("stock", "stock.shelf_life.changed", FoodId, z.object({})),
  /** A named shelf life was made, edited or deleted (C2b). */
  eventSchema("stock", "stock.shelf_lives.changed", ShelfLifeId, z.object({})),
  /** A food was marked as never kept in stock, or put back (B9a). */
  eventSchema("stock", "stock.not_stocked.changed", FoodId, z.object({})),
  /** A category's minimum in stock was set, changed or taken away (B9). */
  eventSchema("stock", "stock.keep_stocked.changed", FoodId, z.object({})),
  /** The household's reminder time or printed date order changed (C6, D14). The subject is always `settings`. */
  eventSchema("stock", "stock.settings.changed", z.literal("settings"), z.object({})),
]);
export type StockEvent = z.infer<typeof StockEvent>;

/** What the module says to publish: the type, subject and data. The rest of the envelope is added when it is saved. */
export type StockEventDraft = StockEvent extends infer Event
  ? Event extends StockEvent
    ? Pick<Event, "type" | "subject" | "data">
    : never
  : never;
