// A shelf life and a product's pick (C2) as typed into boxes, read into what stock takes. Pure functions. Every number is a whole
// number above 0 of days, months or years; nothing is guessed or clamped.
import type { SetFoodShelfLifeInput, ShelfLifeValues, ShelfLifeView } from "@gramstock/stock-contract/inputs";
import { UNIT_DAYS } from "@gramstock/stock-contract/records";
import type { AskedDateType, DateType, ShelfLifeRecord, ShelfLifeUnit } from "@gramstock/stock-contract/records";
import type { ShelfLifeId } from "@gramstock/shared/ids";
import type { CatalogMessages } from "./messages.ts";

export const SHELF_FIELDS = ["sealed", "opened", "frozen", "thawed"] as const;
export type ShelfField = (typeof SHELF_FIELDS)[number];
export const SHELF_UNITS: readonly ShelfLifeUnit[] = ["day", "month", "year"];

/** The longest length stock takes: 100 years in days. */
const MAX_DAYS = 36_500;

/** The boxes of a shelf life, without its name. */
export interface ValuesDraft {
  readonly kind: DateType;
  readonly texts: Readonly<Record<ShelfField, string>>;
  readonly units: Readonly<Record<ShelfField, ShelfLifeUnit>>;
  readonly frozen: boolean;
}

/** What a product's form holds: each choice keeps what was entered under it while another is looked at. */
export interface PickDraft {
  readonly mode: "ask" | "type" | "own";
  readonly ask: AskedDateType;
  /** "" while none is chosen. */
  readonly typeId: ShelfLifeId | "";
  readonly own: ValuesDraft;
}

export type Pick = SetFoodShelfLifeInput["pick"];

export function emptyValues(): ValuesDraft {
  return { kind: "best_before", texts: { sealed: "", opened: "", frozen: "", thawed: "" }, units: { sealed: "month", opened: "day", frozen: "month", thawed: "day" }, frozen: false };
}

export function draftOf(row: ShelfLifeRecord): ValuesDraft {
  const empty = emptyValues();
  const texts = { ...empty.texts };
  const units = { ...empty.units };
  for (const field of SHELF_FIELDS) {
    const days = row[`${field}_days`];
    const unit = row[`${field}_unit`];
    if (days !== null && unit !== null) {
      texts[field] = String(days / UNIT_DAYS[unit]);
      units[field] = unit;
    }
  }
  return { kind: row.date_type, texts, units, frozen: row.usually_frozen };
}

export function pickDraftOf(view: ShelfLifeView | null): PickDraft {
  const row = view?.shelf_life ?? null;
  return {
    mode: view === null || view.pick === "ask" ? "ask" : view.pick === "own" ? "own" : "type",
    ask: view?.date_type === "use_by" ? "use_by" : "best_before",
    typeId: view?.pick === "shelf_life" && row !== null ? row.id : "",
    own: view?.pick === "own" && row !== null ? draftOf(row) : emptyValues(),
  };
}

/** The boxes that hold something other than a whole number above 0. */
export function badLengths(draft: ValuesDraft): ShelfField[] {
  if (draft.kind === "none") {
    return [];
  }
  return SHELF_FIELDS.filter((field) => {
    const text = draft.texts[field].trim();
    return text !== "" && !(/^[1-9]\d{0,4}$/u.test(text) && Number(text) * UNIT_DAYS[draft.units[field]] <= MAX_DAYS);
  });
}

/** It expires, but no length is filled in. */
export function hasNoLength(draft: ValuesDraft): boolean {
  return draft.kind !== "none" && SHELF_FIELDS.every((field) => draft.texts[field].trim() === "");
}

/** The values as stock takes them, or null while something is wrong. */
export function readValues(draft: ValuesDraft): ShelfLifeValues | null {
  if (badLengths(draft).length > 0 || hasNoLength(draft)) {
    return null;
  }
  const length = (field: ShelfField) => (draft.kind === "none" || draft.texts[field].trim() === "" ? null : { amount: Number(draft.texts[field]), unit: draft.units[field] });
  return { date_type: draft.kind, sealed: length("sealed"), opened: length("opened"), frozen: length("frozen"), thawed: length("thawed"), usually_frozen: draft.frozen };
}

/** What the form picks, or null while it is unfinished. */
export function pickOf(draft: PickDraft): Pick | null {
  if (draft.mode === "ask") {
    return { kind: "ask", date_type: draft.ask };
  }
  if (draft.mode === "type") {
    return draft.typeId === "" ? null : { kind: "shelf_life", shelf_life_id: draft.typeId };
  }
  const values = readValues(draft.own);
  return values === null ? null : { kind: "own", values };
}

/** The shelf life that keeps a food the same way as what is typed: the units don't count, only the days (C2). */
export function twinOf(draft: ValuesDraft, rows: readonly ShelfLifeRecord[]): ShelfLifeRecord | null {
  const values = readValues(draft);
  if (values === null) {
    return null;
  }
  const days = (field: ShelfField) => {
    const length = values[field] ?? null;
    return length === null ? null : length.amount * UNIT_DAYS[length.unit];
  };
  return rows.find((row) => row.date_type === values.date_type && row.usually_frozen === draft.frozen && SHELF_FIELDS.every((field) => row[`${field}_days`] === days(field))) ?? null;
}

/** A name as it is compared: case and extra spaces ignored (C2). */
export const shelfNameKey = (name: string): string => name.trim().replace(/\s+/gu, " ").toLowerCase();

/** Everything about how it keeps in one line: "Best before · sealed 6 months · opened 60 days". */
export function describeShelfLife(t: CatalogMessages, row: ShelfLifeRecord): string {
  const lengths = SHELF_FIELDS.flatMap((field) => {
    const days = row[`${field}_days`];
    const unit = row[`${field}_unit`];
    return days === null || unit === null ? [] : [t(`life_${field}`, { length: t(`life_${unit}`, { count: days / UNIT_DAYS[unit] }) })];
  });
  return [t(`life_${row.date_type}`), ...lengths, ...(row.usually_frozen ? [t("life_usually_frozen")] : [])].join(" · ");
}

/** Whether the boxes hold the same as these, units and all: saving a changed unit changes what is shown. */
export function sameValues(draft: ValuesDraft, other: ValuesDraft): boolean {
  return draft.kind === other.kind && draft.frozen === other.frozen && (draft.kind === "none" || SHELF_FIELDS.every((field) => draft.texts[field].trim() === other.texts[field] && (other.texts[field] === "" || draft.units[field] === other.units[field])));
}
