// The catalog's events (ERD section 12): one per kind of visible change, short and without the new state.
// A receiver that needs more asks the catalog's API. Written with the change, in the same transaction
// (`<module>_event`), and kept 30 days. The JSON Schema generated from `CatalogEvent` is committed.
import { z } from "zod";
import { EventData, eventSchema } from "@gramstock/shared/events";
import { FoodId } from "@gramstock/shared/ids";
import { Barcode, SettingKey } from "./records.ts";

export const CatalogEvent = z.discriminatedUnion("type", [
  /** A food was made. Categories made in place (B16) each have their own. */
  eventSchema("catalog", "catalog.food.created", FoodId, EventData),
  /** A food's name, brand, package size or loose flag changed. `previous_package_size`, in thousandths of the food's measure, is there when one package size replaced another (D18). */
  eventSchema("catalog", "catalog.food.changed", FoodId, EventData),
  /** A food was archived (ERD rule 6.3): receivers stop offering it. */
  eventSchema("catalog", "catalog.food.archived", FoodId, EventData),
  /** The subject is the category; `member_id` was put inside it or taken out (B2). */
  eventSchema("catalog", "catalog.membership.changed", FoodId, z.object({ member_id: FoodId })),
  /** The subject is the product; a barcode was added to it or removed (B3). */
  eventSchema("catalog", "catalog.barcode.changed", FoodId, z.object({ barcode: Barcode })),
  /** A person changed their catalog settings (B19). The subject is always `settings`. */
  eventSchema("catalog", "catalog.settings.changed", z.literal("settings"), z.object({})),
  /** The subject is the food; the household's pick for `setting_key` was made or cleared (B6). */
  eventSchema("catalog", "catalog.inheritance.changed", FoodId, z.object({ setting_key: SettingKey })),
]);
export type CatalogEvent = z.infer<typeof CatalogEvent>;

/** What the module says to publish: the type, subject and data. The rest of the envelope is added when it is saved. */
export type CatalogEventDraft = CatalogEvent extends infer Event
  ? Event extends CatalogEvent
    ? Pick<Event, "type" | "subject" | "data">
    : never
  : never;
