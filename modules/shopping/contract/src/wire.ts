// The shapes as they travel over HTTP: amounts as numbers in g or ml.
import { z } from "zod";
import { toNumber, WireAmount } from "@gramstock/shared/amounts/shared";
import { EntryRecord } from "./records.ts";

export const EntryWire = EntryRecord.extend({ amount: WireAmount.nullable() });
export type EntryWire = z.infer<typeof EntryWire>;

export function entryToWire(row: EntryRecord): EntryWire {
  return { ...row, amount: row.amount === null ? null : toNumber(row.amount) };
}
